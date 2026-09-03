import { z } from "zod";

export const changeRequestSchema = z.object({
  title: z.string().trim().min(5, "Informe um título com pelo menos 5 caracteres.").max(200),
  description: z.string().trim().min(10, "Descreva a mudança.").max(5000),
  justification: z.string().trim().min(5, "Informe a justificativa.").max(3000),
  impact: z.string().trim().min(5, "Informe o impacto esperado.").max(3000),
  implementationPlan: z.string().trim().min(5, "Informe o plano de implementação.").max(5000),
  rollbackPlan: z.string().trim().min(5, "Informe o plano de rollback.").max(5000),
  testPlan: z.string().trim().min(5, "Informe o plano de testes.").max(5000),
  risk: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  plannedStartAt: z.string().trim().optional(),
  plannedEndAt: z.string().trim().optional(),
}).superRefine((value, context) => {
  if (value.plannedStartAt && value.plannedEndAt && new Date(value.plannedEndAt) < new Date(value.plannedStartAt)) {
    context.addIssue({ code: "custom", path: ["plannedEndAt"], message: "O término planejado deve ocorrer após o início." });
  }
});
