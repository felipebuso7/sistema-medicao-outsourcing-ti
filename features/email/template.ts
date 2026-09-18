import { z } from "zod";

export const TEMPLATE_VARIABLES = ["empresa", "departamento", "competencia", "periodo_medicao", "total", "ajustes", "quantidade_boletins", "quantidade_ativos"] as const;
export type EmailTemplate = { subject: string; body: string };
export const templateSchema = z.object({
  subject: z.string().trim().min(5).max(240).refine(value => !/[\r\n]/.test(value), "Assunto não pode conter quebra de linha."),
  body: z.string().trim().min(20).max(10000),
}).superRefine((value, ctx) => {
  for (const field of ["subject", "body"] as const) {
    const stripped = value[field].replace(/\{\{([a-z_]+)\}\}/g, (_, key: string) => {
      if (!(TEMPLATE_VARIABLES as readonly string[]).includes(key)) ctx.addIssue({ code: "custom", path: [field], message: `Variável desconhecida: ${key}` });
      return "";
    });
    if (/[{}]/.test(stripped)) ctx.addIssue({ code: "custom", path: [field], message: "Use variáveis no formato {{competencia}}." });
  }
});

export const DEFAULT_BM_TEMPLATE: EmailTemplate = {
  subject: "Outsourcing de TI | Boletim de Medição - {{departamento}} | Ref. {{competencia}}",
  body: "Prezados,\n\nSegue o Boletim de Medição referente aos ativos de outsourcing de TI do departamento {{departamento}}, para conferência.\n\nEmpresa: {{empresa}}\nObra / Depto: {{departamento}}\nPeríodo da medição: {{periodo_medicao}}\nValor total medido: {{total}}\nTotal de ativos: {{quantidade_ativos}}\n\n{{ajustes}}\n\nSolicitamos a conferência do documento anexo. Após 3 dias, caso não haja contestação, o BM estará disponível para liberação ao faturamento fiscal.\n\nAtenciosamente,\nGESTÃO DE OUTSOURCING | SERVICIA",
};

export function renderEmailTemplate(template: EmailTemplate, values: Partial<Record<typeof TEMPLATE_VARIABLES[number], string>>): EmailTemplate {
  const valid = templateSchema.parse(template);
  const replace = (text: string) => text.replace(/\{\{([a-z_]+)\}\}/g, (_, key: typeof TEMPLATE_VARIABLES[number]) => {
    if (values[key] === undefined) throw new Error(`Valor não fornecido para ${key}.`);
    return values[key];
  });
  const result = { subject: replace(valid.subject), body: replace(valid.body) };
  if (/[\r\n]/.test(result.subject) || result.subject.length > 240 || result.body.length > 10000) throw new Error("Mensagem renderizada excede limites ou contém assunto inválido.");
  return result;
}
