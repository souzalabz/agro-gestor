export function normalizeWhatsAppPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = input.replace(/\D/g, "");
  if (digits.length === 0) return null;

  if (digits.startsWith("55") && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

export function whatsappLink(
  phone: string | null | undefined,
  message: string,
): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const text = encodeURIComponent(message);
  return `https://wa.me/${normalized ?? ""}?text=${text}`;
}

export function inviteWhatsAppMessage(orgName: string, link: string): string {
  return `Olá! Você foi convidado para a equipe de ${orgName} no AgroGestor. Ative seu acesso por aqui: ${link}`;
}

export function alertsWhatsAppMessage(
  orgName: string,
  alerts: Array<{ title: string; detail: string }>,
): string {
  const lines = alerts.map((alert) => `• ${alert.title} — ${alert.detail}`);
  return `Alertas do AgroGestor · ${orgName}\n\n${lines.join("\n")}`;
}
