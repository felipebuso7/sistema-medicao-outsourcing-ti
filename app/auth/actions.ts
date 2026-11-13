"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEmailProvider } from "@/features/email/email-provider";

const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha deve possuir ao menos 8 caracteres."),
});
const emailSchema = z.string().trim().email("Informe um e-mail válido.");
const accessRequestSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome completo.").max(160),
  email: emailSchema,
  website: z.string().max(0),
});
const passwordSchema = z.object({
  password: z.string().min(8, "A senha deve possuir ao menos 8 caracteres."),
  confirmation: z.string(),
}).refine((value) => value.password === value.confirmation, { path: ["confirmation"], message: "As senhas não coincidem." });
const recoveryOtpSchema = z.object({
  email: emailSchema,
  token: z.string().trim().regex(/^\d{6,8}$/, "Informe o código numérico recebido por e-mail."),
});

export type LoginState = { error?: string };

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Credenciais inválidas ou usuário sem acesso." };
  const [{ data: claims }, { data: suspended }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("is_platform_suspended"),
  ]);
  if (suspended && claims?.claims?.sub) {
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", claims.claims.sub);
    if (!roles?.some(item => item.role === "OWNER")) { await supabase.auth.signOut(); return { error: "A plataforma está temporariamente suspensa. Entre em contato com o proprietário do sistema." }; }
  }
  redirect("/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const origin = process.env.VERCEL_ENV === "production"
    ? "https://oneflow.tec.br"
    : (process.env.APP_URL ?? "http://localhost:3000").trim().replace(/\/$/, "");
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${origin}/auth/recovery`,
  });
  if (error) {
    console.error("Falha ao solicitar recuperação de senha", { code: error.code, status: error.status, message: error.message });
    return { error: "Não foi possível enviar ou validar o e-mail. Confira o endereço e tente novamente em alguns minutos." };
  }
  return { error: "LINK_ENVIADO" };
}

export async function requestPlatformAccess(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = accessRequestSchema.safeParse({ name: formData.get("name"), email: formData.get("email"), website: formData.get("website") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const admin = createAdminClient();
  const inserted = await admin.from("access_requests").insert({
    full_name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    requested_role: "TI_VIEWER",
  }).select("id").single();
  if (inserted.error && inserted.error.code !== "23505") return { error: "Não foi possível registrar a solicitação. Tente novamente mais tarde." };
  if (!inserted.error && inserted.data) {
    await admin.from("audit_logs").insert({ action: "ACCESS_REQUESTED", entity_type: "access_requests", entity_id: inserted.data.id, metadata: { channel: "LOGIN" } });
    const notificationEmail = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
    if (notificationEmail && (process.env.EMAIL_MODE ?? "dry-run").toLowerCase() !== "dry-run") {
      try {
        await getEmailProvider().send({
          to: [notificationEmail], cc: [], bcc: [], attachments: [], idempotencyKey: randomUUID(),
          subject: "Nova solicitação de acesso — Gestão de Outsourcing",
          text: `Uma nova solicitação aguarda sua aprovação.\n\nNome: ${parsed.data.name}\nE-mail: ${parsed.data.email}\n\nAcesse Administração > Solicitações de acesso para aprovar ou rejeitar.`,
        });
      } catch { /* A solicitação permanece visível na Administração mesmo se o SMTP falhar. */ }
    }
  }
  return { error: "SOLICITACAO_ENVIADA" };
}

export type PasswordState = { error?: string; success?: string };
export async function verifyPasswordRecoveryOtp(_: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = recoveryOtpSchema.safeParse({ email: formData.get("email"), token: formData.get("token") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email.toLowerCase(), token: parsed.data.token, type: "recovery" });
  if (error) return { error: "Código inválido ou expirado. Solicite uma nova redefinição de senha." };
  redirect("/definir-senha");
}

export async function updatePassword(_: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = passwordSchema.safeParse({ password: formData.get("password"), confirmation: formData.get("confirmation") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { error: "Link expirado ou sessão inválida. Solicite um novo link." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Não foi possível definir a senha. Solicite um novo link." };
  redirect("/dashboard?password=updated");
}
