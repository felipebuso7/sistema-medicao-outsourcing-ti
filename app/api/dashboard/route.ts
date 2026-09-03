import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentCompetence } from "@/lib/domain";

export async function GET() {
  const competence = currentCompetence();
  const [assets, companies, units, extras, measurements, sync, catalog] = await Promise.all([
    db.asset.findMany({ include: { company: true, orgUnit: true, catalogItem: true } }),
    db.company.count({ where: { active: true } }),
    db.orgUnit.count({ where: { active: true } }),
    db.extraCharge.findMany({ where: { competence, status: "APPROVED" } }),
    db.measurement.findMany({
      orderBy: { createdAt: "desc" },
      include: { company: true, orgUnit: true, emailLogs: true }
    }),
    db.syncRun.findFirst({ orderBy: { createdAt: "desc" } }),
    db.catalogItem.findMany({ include: { prices: true } })
  ]);
  return NextResponse.json({
    competence,
    stats: {
      activeAssets: assets.filter((a) => a.status === "ACTIVE").length,
      unmappedAssets: assets.filter((a) => !a.catalogItemId).length,
      companies,
      units,
      extraCents: extras.reduce((sum, e) => sum + (e.nature === "CREDIT" ? -e.totalCents : e.totalCents), 0),
      generated: measurements.filter((m) => m.status === "GENERATED").length,
      sent: measurements.filter((m) => m.status === "SENT").length,
      totalCents: measurements
        .filter((m) => m.competence === competence)
        .reduce((sum, m) => sum + m.totalCents, 0)
    },
    assets,
    measurements,
    sync,
    catalog
  });
}
