import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type DocumentLogo = { bytes: Uint8Array; custom: boolean };

/** Loads the managed Servicia document logo, falling back safely to the approved default. */
export async function loadDocumentLogo(): Promise<DocumentLogo> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const result = await createAdminClient().storage.from("branding-assets").download("document-logo.png");
    if (!result.error && result.data) return { bytes: new Uint8Array(await result.data.arrayBuffer()), custom: true };
  } catch { /* A PDF must still be generated when branding storage is temporarily unavailable. */ }
  return { bytes: new Uint8Array(await readFile(join(process.cwd(), "public", "images", "servicia-facilities-logo-white.png"))), custom: false };
}
