import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  await db.emailLog.deleteMany();
  await db.measurementItem.deleteMany();
  await db.measurement.deleteMany();
  await db.extraCharge.deleteMany();
  await db.recipient.deleteMany();
  await db.asset.deleteMany();
  await db.price.deleteMany();
  await db.catalogItem.deleteMany();
  await db.orgUnit.deleteMany();
  await db.company.deleteMany();
  await db.syncRun.deleteMany();

  const company = await db.company.create({
    data: {
      legalName: "Servicia Facilities Services Ltda.",
      tradeName: "Servicia",
      taxId: "00.000.000/0001-00",
      internalCode: "SVC"
    }
  });
  const unit = await db.orgUnit.create({
    data: {
      companyId: company.id,
      code: "P72",
      name: "Planejamento (Projeto 72)",
      contract: "Contrato Outsourcing 2026",
      department: "Planejamento"
    }
  });
  const notebook = await db.catalogItem.create({
    data: {
      code: "NOTEBOOK-PADRAO",
      name: "Notebook - Padrão",
      category: "Notebook",
      matchRule: "Notebook Padrão|Notebook Padrão - Outsourcing"
    }
  });
  const monitor = await db.catalogItem.create({
    data: {
      code: "MONITOR-24",
      name: "Monitor - 24 polegadas",
      category: "Monitor",
      matchRule: "Monitor - Outsourcing 24"
    }
  });
  await db.price.createMany({
    data: [
      {
        catalogItemId: notebook.id,
        amountCents: 17900,
        validFrom: new Date("2026-01-01T00:00:00.000Z")
      },
      {
        catalogItemId: monitor.id,
        amountCents: 5000,
        validFrom: new Date("2026-01-01T00:00:00.000Z")
      }
    ]
  });
  await db.asset.createMany({
    data: [
      {
        sourceId: "milldesk-342",
        hostname: "SVC-NB-00342",
        serial: "SN-NB-342",
        patrimony: "PAT-342",
        sourceType: "Notebook Padrão",
        model: "Latitude 5440",
        userName: "Laís dos Santos Batista",
        companyId: company.id,
        orgUnitId: unit.id,
        catalogItemId: notebook.id,
        billableFrom: new Date("2026-01-01T00:00:00.000Z"),
        sourcePayload: JSON.stringify({ enabled: true, location: "Servicia", department: unit.name })
      },
      {
        sourceId: "milldesk-343",
        hostname: "SVC-MN-00343",
        serial: "SN-MN-343",
        patrimony: "PAT-343",
        sourceType: "Monitor - Outsourcing 24",
        model: "P2422H",
        userName: "Laís dos Santos Batista",
        companyId: company.id,
        orgUnitId: unit.id,
        catalogItemId: monitor.id,
        billableFrom: new Date("2026-02-10T00:00:00.000Z"),
        sourcePayload: JSON.stringify({ enabled: true, location: "Servicia", department: unit.name })
      }
    ]
  });
  await db.recipient.create({
    data: {
      companyId: company.id,
      orgUnitId: unit.id,
      name: "Fiscal de demonstração",
      email: "fiscal.demo@example.invalid"
    }
  });
  await db.extraCharge.create({
    data: {
      competence: "2026-07",
      companyId: company.id,
      orgUnitId: unit.id,
      serial: "SN-MN-343",
      description: "Crédito de indisponibilidade do monitor",
      nature: "CREDIT",
      unitCents: 1000,
      totalCents: 1000
    }
  });
  await db.syncRun.create({
    data: {
      provider: "DEMO",
      status: "SUCCESS",
      imported: 2,
      finishedAt: new Date(),
      message: "Base de demonstração carregada."
    }
  });
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await db.$disconnect();
    process.exit(1);
  });
