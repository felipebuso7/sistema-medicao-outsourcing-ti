import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentCompetence, money } from "@/lib/domain";

function csvCell(value: string | number | null | undefined) {
  const normalized = value == null ? "" : String(value);
  return `"${normalized.replaceAll('"', '""')}"`;
}

export async function GET(request: NextRequest) {
  const competence = request.nextUrl.searchParams.get("competence") ?? currentCompetence();
  const measurements = await db.measurement.findMany({
    where: { competence },
    orderBy: [{ company: { tradeName: "asc" } }, { orgUnit: { name: "asc" } }],
    include: {
      company: true,
      orgUnit: true,
      items: true
    }
  });

  const rows = [
    [
      "competencia",
      "empresa",
      "cnpj",
      "obra",
      "codigo_obra",
      "contrato",
      "departamento",
      "qtd_itens",
      "valor_recorrente",
      "valor_ajustes",
      "valor_total",
      "status",
      "gerado_em",
      "enviado_em"
    ],
    ...measurements.map((measurement) => [
      measurement.competence,
      measurement.company.tradeName,
      measurement.company.taxId,
      measurement.orgUnit.name,
      measurement.orgUnit.code,
      measurement.orgUnit.contract,
      measurement.orgUnit.department,
      measurement.items.reduce((sum, item) => sum + item.quantity, 0),
      money(measurement.recurringCents),
      money(measurement.extraCents),
      money(measurement.totalCents),
      measurement.status,
      measurement.createdAt.toISOString(),
      measurement.sentAt?.toISOString()
    ])
  ];

  const csv = rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="consolidado-fiscal-${competence}.csv"`
    }
  });
}
