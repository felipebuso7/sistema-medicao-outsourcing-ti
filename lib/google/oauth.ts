import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive.file"];

type OAuthConfig = { clientId: string; clientSecret: string; redirectUri: string; encryptionKey: Buffer; stateSecret: string };

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuração ${name} ausente.`);
  return value;
}

export function getGoogleOAuthConfig(): OAuthConfig {
  const appUrl = required("APP_URL");
  const encryptionKey = Buffer.from(required("GOOGLE_OAUTH_TOKEN_ENCRYPTION_KEY"), "base64url");
  if (encryptionKey.length !== 32) throw new Error("GOOGLE_OAUTH_TOKEN_ENCRYPTION_KEY deve ter 32 bytes em Base64URL.");
  return { clientId: required("GOOGLE_CLIENT_ID"), clientSecret: required("GOOGLE_CLIENT_SECRET"), redirectUri: `${new URL(appUrl).origin}/api/integrations/google/callback`, encryptionKey, stateSecret: required("GOOGLE_OAUTH_STATE_SECRET") };
}

export function isGoogleOAuthConfigured() {
  try { getGoogleOAuthConfig(); return true; } catch { return false; }
}

export function encryptGoogleRefreshToken(value: string) {
  const { encryptionKey } = getGoogleOAuthConfig();
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptGoogleRefreshToken(value: string) {
  const [ivText, tagText, ciphertextText] = value.split(".");
  if (!ivText || !tagText || !ciphertextText) throw new Error("Token Google armazenado em formato inválido.");
  const { encryptionKey } = getGoogleOAuthConfig(); const decipher = createDecipheriv("aes-256-gcm", encryptionKey, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
}

export function createGoogleState(userId: string) {
  const issuedAt = Date.now(); const nonce = randomBytes(18).toString("base64url"); const payload = `${userId}.${issuedAt}.${nonce}`;
  const signature = createHmac("sha256", getGoogleOAuthConfig().stateSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyGoogleState(value: string, userId: string) {
  const [stateUserId, issuedAtText, nonce, signature] = value.split(".");
  if (!stateUserId || !issuedAtText || !nonce || !signature || stateUserId !== userId) return false;
  const payload = `${stateUserId}.${issuedAtText}.${nonce}`; const expected = createHmac("sha256", getGoogleOAuthConfig().stateSecret).update(payload).digest("base64url");
  const given = Buffer.from(signature); const expectedBuffer = Buffer.from(expected);
  return given.length === expectedBuffer.length && timingSafeEqual(given, expectedBuffer) && Date.now() - Number(issuedAtText) < 10 * 60_000;
}

export function googleAuthorizationUrl(state: string) {
  const config = getGoogleOAuthConfig(); const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", access_type: "offline", prompt: "consent", include_granted_scopes: "true", scope: GOOGLE_SCOPES.join(" "), state }).toString();
  return url.toString();
}

export async function exchangeGoogleCode(code: string) {
  const config = getGoogleOAuthConfig(); const response = await fetch(GOOGLE_TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: "authorization_code" }), cache: "no-store" });
  const payload = await response.json() as { refresh_token?: string; access_token?: string; scope?: string; error?: string };
  if (!response.ok || !payload.refresh_token || !payload.access_token) throw new Error(payload.error ?? "Google não retornou acesso permanente.");
  return { refreshToken: payload.refresh_token, accessToken: payload.access_token, scopes: payload.scope?.split(" ") ?? GOOGLE_SCOPES };
}
