import { db } from "../lib/db";
import { currentCompetence } from "../lib/domain";
import { previewMeasurement } from "../lib/measurement";

const dryRun = process.argv.includes("--dry-run");
if (!dryRun) throw new Error("Automação real bloqueada. Execute com --dry-run.");
const units = await db.orgUnit.findMany({ where: { active: true } });
for (const unit of units) {
  try {
    const preview = await previewMeasurement(currentCompetence(), unit.id);
    console.log(`[DRY-RUN] ${preview.unit.name}: R$ ${(preview.totalCents / 100).toFixed(2)}`);
  } catch (error) {
    console.error(`[BLOQUEADO] ${unit.name}: ${error instanceof Error ? error.message : error}`);
  }
}
await db.$disconnect();
