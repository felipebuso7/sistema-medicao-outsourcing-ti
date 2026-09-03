import { db } from "@/lib/db";
import { applyAdjustment, competenceBounds, isBillable, resolvePrice } from "@/lib/domain";

export class MeasurementError extends Error {
  constructor(
    message: string,
    public code: "UNMAPPED_ASSET" | "MISSING_PRICE" | "EMPTY_MEASUREMENT" | "MISSING_RECIPIENT"
  ) {
    super(message);
  }
}

export async function previewMeasurement(competence: string, orgUnitId: string) {
  const { end } = competenceBounds(competence);
  const unit = await db.orgUnit.findUnique({
    where: { id: orgUnitId },
    include: {
      company: true,
      recipients: { where: { active: true } },
      assets: {
        include: { catalogItem: { include: { prices: true } } }
      },
      extras: { where: { competence, status: "APPROVED" } }
    }
  });
  if (!unit) throw new Error("Obra/unidade não encontrada.");

  const assets = unit.assets.filter((asset) => isBillable(asset, competence));
  if (!assets.length) throw new MeasurementError("Nenhum ativo faturável na competência.", "EMPTY_MEASUREMENT");
  const unmapped = assets.filter((asset) => !asset.catalogItem);
  if (unmapped.length) {
    throw new MeasurementError(
      `${unmapped.length} ativo(s) sem mapeamento: ${unmapped.map((a) => a.hostname).join(", ")}`,
      "UNMAPPED_ASSET"
    );
  }

  const items = assets.map((asset) => {
    const catalog = asset.catalogItem!;
    const price = resolvePrice(catalog.prices, {
      companyId: unit.companyId,
      orgUnitId: unit.id,
      at: end
    });
    if (!price) {
      throw new MeasurementError(`Item sem preço vigente: ${catalog.name}`, "MISSING_PRICE");
    }
    const adjustment = unit.extras.find(
      (extra) => extra.serial && asset.serial && extra.serial === asset.serial
    );
    const nature = (adjustment?.nature ?? "NORMAL") as
      | "NORMAL"
      | "DEBIT"
      | "CREDIT"
      | "REPLACEMENT";
    const totalCents = applyAdjustment(price.amountCents, nature, adjustment?.totalCents ?? 0);
    return {
      assetSourceId: asset.sourceId,
      hostname: asset.hostname,
      serial: asset.serial,
      userName: asset.userName,
      catalogCode: catalog.code,
      description: catalog.name,
      quantity: 1,
      unitCents: price.amountCents,
      recurringCents: price.amountCents,
      adjustmentCents: totalCents - price.amountCents,
      totalCents,
      nature
    };
  });

  const assetExtraIds = new Set(
    unit.extras.filter((extra) => extra.serial).map((extra) => extra.id)
  );
  const standaloneExtras = unit.extras
    .filter((extra) => !assetExtraIds.has(extra.id) || !items.some((item) => item.serial === extra.serial))
    .map((extra) => {
      const signed = extra.nature === "CREDIT" ? -extra.totalCents : extra.totalCents;
      return {
        assetSourceId: null,
        hostname: null,
        serial: extra.serial,
        userName: null,
        catalogCode: "EXTRA",
        description: extra.description,
        quantity: extra.quantity,
        unitCents: extra.unitCents,
        recurringCents: 0,
        adjustmentCents: signed,
        totalCents: signed,
        nature: extra.nature
      };
    });

  const allItems = [...items, ...standaloneExtras];
  const recurringCents = items.reduce((sum, item) => sum + item.recurringCents, 0);
  const totalCents = allItems.reduce((sum, item) => sum + item.totalCents, 0);
  return {
    competence,
    company: unit.company,
    unit: { id: unit.id, name: unit.name, code: unit.code, contract: unit.contract },
    recipients: unit.recipients,
    items: allItems,
    recurringCents,
    extraCents: totalCents - recurringCents,
    totalCents
  };
}

export async function generateMeasurement(competence: string, orgUnitId: string) {
  const preview = await previewMeasurement(competence, orgUnitId);
  const snapshot = JSON.stringify(preview);
  return db.measurement.upsert({
    where: {
      competence_companyId_orgUnitId: {
        competence,
        companyId: preview.company.id,
        orgUnitId
      }
    },
    update: {},
    create: {
      competence,
      companyId: preview.company.id,
      orgUnitId,
      status: "GENERATED",
      recurringCents: preview.recurringCents,
      extraCents: preview.extraCents,
      totalCents: preview.totalCents,
      snapshot,
      items: { create: preview.items }
    },
    include: { company: true, orgUnit: true, items: true }
  });
}
