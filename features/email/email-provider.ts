import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

export type EmailMessage = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  html?: string;
  attachments: Array<{ filename: string; content: Uint8Array; contentType: string }>;
  idempotencyKey: string;
};
export type EmailResult = { provider: string; messageId: string; acceptedAt: string };
export interface EmailProvider { send(message: EmailMessage): Promise<EmailResult> }
export type EmailMode = "dry-run" | "smtp" | "resend";
export type EmailConfiguration = { mode: EmailMode; provider: string; ready: boolean; missing: string[] };

type Transport = { sendMail(input: Record<string, unknown>): Promise<{ messageId?: string; accepted?: unknown[]; rejected?: unknown[] }> };
type Fetcher = typeof fetch;
export const SERVICIA_EMAIL_SIGNATURE = "Gestão de Outsourcing | Servicia";
export const SERVICIA_EMAIL_DISPLAY_NAME = "Servicia - Outsourcing";

function brandedFrom(value: string) {
  return /<[^>]+>/.test(value) ? value : `${SERVICIA_EMAIL_DISPLAY_NAME} <${value}>`;
}

export function ensureServiciaEmailSignature(text: string) {
  const withoutSignature = text.trimEnd().replace(/\n*(?:Atenciosamente,\s*\n)?(?:gestão de outsourcing\s*\|\s*servicia)\s*$/i, "").trimEnd();
  return `${withoutSignature}\n\nAtenciosamente,\n${SERVICIA_EMAIL_SIGNATURE}`;
}

export function renderServiciaEmailHtml(text: string) {
  const signed = ensureServiciaEmailSignature(text);
  const escaped = signed.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const message = escaped.replace(/\n*Atenciosamente,\s*\nGestão de Outsourcing \| Servicia\s*$/i, "").replace(/^(Empresa:|Obra \/ Depto:|Período da medição:|Valor total medido:|Total de ativos:|Ajustes, créditos e descontos:|Link da planilha:)/gm, "<strong>$1</strong>");
  const baseUrl = (process.env.APP_URL ?? "https://oneflow.tec.br").replace(/\/$/, "");
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#0c2c3d;font-size:14px;line-height:1.55"><div style="white-space:pre-wrap">${message.trimEnd()}</div><div style="margin-top:28px;padding-top:14px;border-top:3px solid #ef762f;width:400px;max-width:100%"><img src="${baseUrl}/images/servicia-facilities-logo.png" alt="Servicia Facilities Services" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none"/><div style="margin-top:8px;font-size:11px;font-weight:700;letter-spacing:.4px;color:#0c2c3d">${SERVICIA_EMAIL_SIGNATURE}</div></div></div>`;
}

function assertRecipients(message: EmailMessage) {
  if (!message.to.length) throw new Error("Ao menos um destinatário principal é obrigatório.");
}

export class DryRunEmailProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<EmailResult> {
    assertRecipients(message);
    return { provider: "dry-run", messageId: `dry-${randomUUID()}`, acceptedAt: new Date().toISOString() };
  }
}

export class SmtpEmailProvider implements EmailProvider {
  constructor(private transport: Transport, private from: string) {}
  async send(message: EmailMessage): Promise<EmailResult> {
    assertRecipients(message);
    const signedText = ensureServiciaEmailSignature(message.text);
    const domain = this.from.slice(this.from.lastIndexOf("@") + 1);
    const result = await this.transport.sendMail({
      from: brandedFrom(this.from),
      to: message.to,
      cc: message.cc,
      bcc: message.bcc,
      subject: message.subject,
      text: signedText,
      html: message.html ?? renderServiciaEmailHtml(signedText),
      attachments: message.attachments.map(attachment => ({ filename: attachment.filename, content: Buffer.from(attachment.content), contentType: attachment.contentType })),
      headers: { "X-Servicia-Idempotency-Key": message.idempotencyKey },
      messageId: `<${message.idempotencyKey}@${domain}>`,
    });
    if (result.rejected?.length || !result.accepted?.length) throw new Error("O servidor SMTP não aceitou os destinatários.");
    if (!result.messageId) throw new Error("O servidor SMTP não retornou identificação da mensagem.");
    return { provider: "smtp", messageId: result.messageId, acceptedAt: new Date().toISOString() };
  }
}

export class ResendEmailProvider implements EmailProvider {
  constructor(private apiKey: string, private from: string, private fetcher: Fetcher = fetch) {}
  async send(message: EmailMessage): Promise<EmailResult> {
    assertRecipients(message);
    const signedText = ensureServiciaEmailSignature(message.text);
    const response = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey,
      },
      body: JSON.stringify({
        from: brandedFrom(this.from),
        to: message.to,
        cc: message.cc.length ? message.cc : undefined,
        bcc: message.bcc.length ? message.bcc : undefined,
        subject: message.subject,
        text: signedText,
        html: message.html ?? renderServiciaEmailHtml(signedText),
        attachments: message.attachments.map(attachment => ({ filename: attachment.filename, content: Buffer.from(attachment.content).toString("base64") })),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`O serviço de e-mail recusou o envio (HTTP ${response.status}).`);
    const payload: unknown = await response.json();
    const messageId = typeof payload === "object" && payload !== null && "id" in payload && typeof payload.id === "string" ? payload.id : null;
    if (!messageId) throw new Error("O serviço de e-mail não retornou identificação da mensagem.");
    return { provider: "resend", messageId, acceptedAt: new Date().toISOString() };
  }
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuração ${name} ausente.`);
  return value;
}

function configuredMode(): EmailMode {
  const mode = (process.env.EMAIL_MODE ?? "dry-run").trim().toLowerCase();
  if (mode === "dry-run" || mode === "smtp" || mode === "resend") return mode;
  throw new Error(`Provedor de e-mail '${mode}' não configurado.`);
}

export function getEmailConfiguration(): EmailConfiguration {
  const mode = configuredMode();
  const requirements = mode === "smtp"
    ? ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "ADMIN_NOTIFICATION_EMAIL"]
    : mode === "resend"
      ? ["RESEND_API_KEY", "RESEND_FROM", "ADMIN_NOTIFICATION_EMAIL"]
      : [];
  const missing = requirements.filter(name => !process.env[name]?.trim());
  return { mode, provider: mode === "resend" ? "Resend API" : mode === "smtp" ? "SMTP" : "Simulação", ready: mode !== "dry-run" && missing.length === 0, missing };
}

export function getEmailProvider(): EmailProvider {
  const mode = configuredMode();
  if (mode === "dry-run") return new DryRunEmailProvider();
  if (mode === "resend") return new ResendEmailProvider(required("RESEND_API_KEY"), required("RESEND_FROM"));
  const host = required("SMTP_HOST"), user = required("SMTP_USER"), pass = required("SMTP_PASSWORD"), from = required("SMTP_FROM");
  const port = Number(process.env.SMTP_PORT ?? "587");
  const secure = (process.env.SMTP_SECURE ?? String(port === 465)).toLowerCase() === "true";
  if (!/^[a-z0-9.-]+$/i.test(host) || !Number.isInteger(port) || port < 1 || port > 65535 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) throw new Error("Configuração SMTP inválida.");
  return new SmtpEmailProvider(nodemailer.createTransport({ host, port, secure, requireTLS: !secure, auth: { user, pass }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000 }), from);
}
