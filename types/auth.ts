export const APP_ROLES = ["ADMIN", "TI_BILLING", "TI_VIEWER", "FISCAL", "AUDITOR"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export type UserContext = {
  id: string;
  email: string;
  fullName: string;
  roles: AppRole[];
};
