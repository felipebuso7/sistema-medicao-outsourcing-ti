import { readdirSync } from "node:fs";
import { join } from "node:path";

const directory = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(directory).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
const entries = files.map((file) => ({ file, number: Number(file.match(/^\d{8}(\d{4})_/)?.[1]) }));
const duplicates = entries.filter((entry, index) => entries.findIndex((candidate) => candidate.number === entry.number) !== index);
const numbers = [...new Set(entries.map((entry) => entry.number))].sort((a, b) => a - b);

console.log(`Migrations encontradas: ${files.length}`);
console.log(`Última migration local: ${entries.at(-1)?.file ?? "nenhuma"}`);
if (duplicates.length) {
  console.error(`Numeração duplicada: ${duplicates.map((entry) => entry.file).join(", ")}`);
  process.exitCode = 1;
} else {
  console.log("Numeração sem duplicidades.");
}
if (numbers.length) {
  const gaps = Array.from({ length: numbers.at(-1)! - numbers[0] + 1 }, (_, index) => numbers[0] + index).filter((number) => !numbers.includes(number));
  console.log(gaps.length ? `Lacunas numéricas: ${gaps.join(", ")}` : "Nenhuma lacuna numérica entre a primeira e a última migration.");
}
