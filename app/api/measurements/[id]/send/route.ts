import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const measurement = await db.measurement.findUnique({
    where: { id },
    include: { orgUnit: { include: { recipients: { where: { active: true } } } }, emailLogs: true }
  });
  if (!measurement) return NextResponse.json({ error: "Medição não encontrada." }, { status: 404 });
  if (!measurement.orgUnit.recipients.length) {
    return NextResponse.json({ error: "Envio bloqueado: destinatário ausente." }, { status: 422 });
  }
  if (measurement.emailLogs.some((log) => log.status === "SUCCESS")) {
    return NextResponse.json({ error: "Envio duplicado bloqueado." }, { status: 409 });
  }
  const mode = process.env.EMAIL_MODE ?? "dry-run";
  if (mode !== "dry-run") {
    return NextResponse.json(
      { error: "Esta rota legada aceita apenas simulação. Use o fluxo auditável do Boletim de Medição para o envio real." },
      { status: 501 }
    );
  }
  const recipients = measurement.orgUnit.recipients.map((r) => r.email).join(", ");
  await db.$transaction([
    db.emailLog.create({
      data: {
        measurementId: id,
        recipients,
        subject: `Locação de TI | Boletim de Medição - ${measurement.orgUnit.name}`,
        mode: "dry-run",
        status: "SUCCESS"
      }
    }),
    db.measurement.update({ where: { id }, data: { status: "SENT", sentAt: new Date() } })
  ]);
  return NextResponse.json({ ok: true, mode: "dry-run", recipients });
}
