import { db } from "../lib/db";
import { generateMeasurement } from "../lib/measurement";

const competence = process.argv[2] ?? "2026-07";
const unit = await db.orgUnit.findFirst({ where: { active: true } });
if (!unit) throw new Error("Nenhuma obra/unidade cadastrada.");
const measurement = await generateMeasurement(competence, unit.id);
console.log(`Medição ${measurement.id}: ${measurement.competence}, R$ ${(measurement.totalCents / 100).toFixed(2)}`);
await db.$disconnect();
