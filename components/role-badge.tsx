import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/rbac";
import type { Role } from "@/db/schema";

const tone: Record<Role, "brand" | "accent" | "neutral"> = {
  owner: "brand",
  admin: "brand",
  manager: "accent",
  agronomist: "accent",
  field_worker: "neutral",
  finance: "neutral",
  readonly: "neutral",
};

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={tone[role]}>{ROLE_LABELS[role]}</Badge>;
}
