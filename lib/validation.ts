import { z } from "zod";

const emailRequired = z
  .string()
  .trim()
  .max(200)
  .refine((value) => /.+@.+\..+/.test(value), "Informe um e-mail válido.")
  .transform((value) => value.toLowerCase());

const emailOptional = z
  .string()
  .trim()
  .max(200)
  .refine(
    (value) => value.length === 0 || /.+@.+\..+/.test(value),
    "Informe um e-mail válido.",
  )
  .transform((value) => (value.length === 0 ? null : value.toLowerCase()));

export const assignableRoleSchema = z.enum([
  "admin",
  "manager",
  "agronomist",
  "field_worker",
  "finance",
  "readonly",
]);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Texto muito longo.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null));

export const signupSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Informe seu nome.")
    .max(120, "Nome muito longo."),
  email: emailRequired,
  password: z
    .string()
    .min(10, "A senha precisa ter pelo menos 10 caracteres.")
    .max(200, "Senha muito longa."),
  orgName: z
    .string()
    .trim()
    .min(2, "Informe o nome da fazenda ou empresa.")
    .max(120, "Nome muito longo."),
});

export const inviteSignupSchema = signupSchema.omit({ orgName: true });

export const loginSchema = z.object({
  email: emailRequired,
  password: z
    .string()
    .min(1, "Informe a senha.")
    .max(200, "Senha muito longa."),
});

export const farmSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da fazenda.").max(120),
  city: optionalText(120),
  state: z
    .string()
    .trim()
    .max(2)
    .optional()
    .transform((value) => (value ? value.toUpperCase() : null)),
  totalAreaHa: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined
        ? null
        : Number(value),
    z
      .number()
      .min(0, "A área não pode ser negativa.")
      .max(10_000_000, "Área inválida.")
      .nullable(),
  ),
  notes: optionalText(2000),
});

export const farmUpdateSchema = farmSchema.extend({
  farmId: z.string().min(1),
  rowVersion: z.coerce.number().int().min(1),
});

export const inviteSchema = z.object({
  email: emailRequired,
  role: assignableRoleSchema,
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
  phone: optionalText(40),
});

export const orgSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da organização.").max(120),
  billingEmail: emailOptional,
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type FarmInput = z.infer<typeof farmSchema>;
export type InviteInput = z.infer<typeof inviteSchema>;
