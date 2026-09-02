import { z } from "zod";
import { checkPhone } from "../../validations/checkPhone";
import { maskPhone, stripMask } from "../../validations/mask.util";

export default class UserSchema {
  static completeProfileSchema = z.object({
    name: z.string().trim().min(5, "Nome muito curto!").max(60, "Nome muito longo!"),

    phone: z
      .string()
      .nullish()
      .transform((v) => (v ? stripMask(v) : undefined))
      .refine((v) => v === undefined || checkPhone(v), "Celular inválido!")
      // Validado sobre os dígitos, salvo COM máscara (ver DICTIONARY.md).
      .transform((v) => (v ? maskPhone(v) : undefined)),
  });

  static updateProfileSchema = z.object({
    targetId: z.string().min(1, "Target ID obrigatório"),
    name: z.string().trim().min(5, "Nome muito curto!").max(60, "Nome muito longo!"),
    phone: z
      .string()
      .nullish()
      .transform((v) => (v ? stripMask(v) : undefined))
      .refine((v) => v === undefined || checkPhone(v), "Celular inválido!")
      // Validado sobre os dígitos, salvo COM máscara (ver DICTIONARY.md).
      .transform((v) => (v ? maskPhone(v) : undefined)),
  });

  static deleteAccountSchema = z.object({
    targetId: z.string().min(2, "Target ID obrigatório"),
  });

  static inviteUserSchema = z.object({
    email: z.email("E-mail inválido!").max(60, "E-mail muito longo!"),
    companyId: z.string().min(1, "Empresa obrigatória"),
  });
}
