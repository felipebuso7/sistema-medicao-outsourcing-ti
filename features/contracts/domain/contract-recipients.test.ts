import { describe, expect, it } from "vitest";
import { parseContractRecipients } from "./contract-recipients";

describe("contract notification recipients", () => {
  it("normalizes and de-duplicates a multi-line recipient list", () => {
    expect(parseContractRecipients("Comercial@Servicia.com.br; financeiro@servicia.com.br\ncomercial@servicia.com.br")).toEqual([
      "comercial@servicia.com.br", "financeiro@servicia.com.br",
    ]);
  });

  it("rejects malformed addresses instead of silently accepting a future destination", () => {
    expect(() => parseContractRecipients("financeiro@servicia.com.br, endereço inválido")).toThrow("somente e-mails válidos");
  });
});
