import { NextResponse } from "next/server";
import { Webhook } from "svix";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const eventSchema = z.object({
  type: z.enum(["email.sent", "email.delivered", "email.delivery_delayed", "email.bounced", "email.failed", "email.complained"]),
  created_at: z.string().datetime({ offset: true }),
  data: z.object({ email_id: z.string().min(1).max(255) }).passthrough(),
}).passthrough();

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "Webhook indisponível." }, { status: 503 });
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (!id || !timestamp || !signature) return NextResponse.json({ error: "Assinatura ausente." }, { status: 400 });

  const rawBody = await request.text();
  let verified: unknown;
  try {
    verified = new Webhook(secret).verify(rawBody, { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": signature });
  } catch {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 400 });
  }
  const event = eventSchema.safeParse(verified);
  if (!event.success) return NextResponse.json({ error: "Evento inválido." }, { status: 422 });

  const result = await createAdminClient().rpc("record_resend_webhook_event", {
    p_svix_id: id,
    p_message_id: event.data.data.email_id,
    p_event_type: event.data.type,
    p_event_created_at: event.data.created_at,
    p_payload: event.data,
  });
  if (result.error) return NextResponse.json({ error: "Não foi possível registrar o evento." }, { status: 500 });
  return NextResponse.json({ ok: true, duplicate: result.data === false });
}
