import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { renderMeasurementPdf } from "@/lib/pdf";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const measurement = await db.measurement.findUnique({ where: { id } });
  if (!measurement) return NextResponse.json({ error: "Medição não encontrada." }, { status: 404 });
  const bytes = await renderMeasurementPdf(JSON.parse(measurement.snapshot));
  await db.measurement.update({
    where: { id },
    data: { pdfGeneratedAt: new Date() }
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="BM_${measurement.competence}_${id.slice(-6)}.pdf"`
    }
  });
}
