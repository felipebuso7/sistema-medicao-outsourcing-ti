import { describe, expect, it } from "vitest";
import { DEFAULT_BM_TEMPLATE, renderEmailTemplate, templateSchema } from "./template";
import { buildBillingEmail } from "./billing-email";
describe("templates de BM", () => {
  it("valida o padrão", () => { expect(templateSchema.safeParse(DEFAULT_BM_TEMPLATE).success).toBe(true); });
  it("substitui variáveis sem interpretar o conteúdo inserido", () => {
    expect(renderEmailTemplate({ subject: "BM {{departamento}}", body: "Texto completo para {{departamento}}" }, { departamento: "{{total}}" }).subject).toBe("BM {{total}}");
  });
  it.each(["{{senha}}", "{{competencia}", "{competencia}"])("rejeita variável inválida %s", value => {
    expect(templateSchema.safeParse({ ...DEFAULT_BM_TEMPLATE, subject: `BM ${value}` }).success).toBe(false);
  });
  it("bloqueia quebra de linha no assunto, inclusive por substituição", () => {
    expect(templateSchema.safeParse({ ...DEFAULT_BM_TEMPLATE, subject: "Assunto\nBcc: teste@example.com" }).success).toBe(false);
    expect(() => renderEmailTemplate({ subject: "BM {{departamento}}", body: "Texto completo da mensagem do boletim." }, { departamento: "Obra\nOutra" })).toThrow();
  });
  it("não aceita variável sem valor", () => {
    expect(() => renderEmailTemplate(DEFAULT_BM_TEMPLATE, {})).toThrow("Valor não fornecido");
  });
  it("usa template personalizado no construtor do BM", () => {
    const email = buildBillingEmail({ companyName: "Servicia", unitName: "Obra Norte", month: 8, year: 2026, assetCount: 2, finalAmount: 100, debitsAmount: 0, creditsAmount: 0, discountAmount: 0 }, { subject: "Medição {{competencia}}", body: "Segue a medição de {{departamento}}, total {{total}}." });
    expect(email.subject).toBe("Medição 08/2026"); expect(email.body).toContain("Obra Norte");
  });
});
