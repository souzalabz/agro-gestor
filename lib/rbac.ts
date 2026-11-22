import type { Role } from "@/db/schema";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  manager: "Gerente",
  agronomist: "Agrônomo",
  field_worker: "Trabalhador de campo",
  finance: "Financeiro",
  readonly: "Somente leitura",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Controle total, incluindo faturamento e exclusão da conta.",
  admin: "Gerencia fazendas, equipe e configurações.",
  manager: "Coordena a operação das fazendas às quais tem acesso.",
  agronomist: "Cuida do planejamento e das operações de lavoura.",
  field_worker: "Registra pesagens, operações e diário no campo.",
  finance: "Acessa custos e relatórios financeiros.",
  readonly: "Apenas consulta, sem permissão de alteração.",
};

export const ASSIGNABLE_ROLES: Role[] = [
  "admin",
  "manager",
  "agronomist",
  "field_worker",
  "finance",
  "readonly",
];

export function canManageOrg(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function canManageTeam(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function canManageFarms(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function canManageInventory(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function canManageAgriculture(role: Role): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "manager" ||
    role === "agronomist"
  );
}

export function canManageFinance(role: Role): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "manager" ||
    role === "finance"
  );
}

export function canViewFinance(role: Role): boolean {
  return canManageFinance(role) || role === "readonly";
}

export function canViewTeam(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function canViewBilling(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function canManageFleet(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function canPlanHealth(role: Role): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "manager" ||
    role === "agronomist"
  );
}

export function canResolveConflicts(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function isPrivileged(role: Role): boolean {
  return role === "owner" || role === "admin";
}
