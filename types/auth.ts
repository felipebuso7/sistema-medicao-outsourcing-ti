export const APP_ROLES = ["ADMIN", "TI_BILLING", "TI_VIEWER", "FISCAL", "AUDITOR"] as const;
export type AppRole = (typeof APP_ROLES)[number] | "OWNER";
export const roleSummary: Record<AppRole, string> = { OWNER: "(proprietário mestre)", ADMIN: "(administração completa)", TI_BILLING: "(opera BMs e ativos)", TI_VIEWER: "(somente consulta)", FISCAL: "(faturamento fiscal)", AUDITOR: "(consulta e auditoria)" };
export function roleLabel(role: AppRole) { return `${role} ${roleSummary[role]}`; }

export type UserContext = {
  id: string;
  email: string;
  fullName: string;
  roles: AppRole[];
};
