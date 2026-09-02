import { z } from "zod";

import { FINANCE_CATEGORY_TYPES } from "../types/category.type";
import { PAYMENT_METHODS, TRANSACTION_TYPES } from "../types/transaction.document";

export default class RecurringAccountSchema {
  static saveSchema = z
    .object({
      recurringAccountId: z
        .string()
        .nullish()
        .transform((v) => v ?? undefined),
      type: z.enum(TRANSACTION_TYPES, { message: "Tipo inválido" }),
      category: z.enum(FINANCE_CATEGORY_TYPES, {
        message: "Categoria inválida",
      }),
      subcategoryId: z
        .string()
        .nullish()
        .transform((v) => v || undefined),
      companyId: z
        .string()
        .nullish()
        .transform((v) => v || undefined),
      companyName: z
        .string()
        .trim()
        .max(60, "Máximo 60 caracteres")
        .nullish()
        .transform((v) => v || undefined),
      amount: z.number().positive("Valor deve ser maior que zero"),
      paymentMethod: z.enum(PAYMENT_METHODS, {
        message: "Forma de pagamento inválida",
      }),
      accountId: z.string().min(1, "Conta obrigatória"),
      day: z.number().int().min(1, "Dia inválido").max(31, "Dia inválido"),
      startMonth: z.number(),
      endMonth: z
        .number()
        .nullish()
        .transform((v) => v ?? undefined),
      isRecurring: z.boolean(),
      description: z
        .string()
        .trim()
        .max(200, "Máximo 200 caracteres")
        .nullish()
        .transform((v) => v || undefined),
    })
    .refine((data) => !data.isRecurring || data.endMonth === undefined, {
      message: "Cadastro recorrente não pode ter mês final.",
      path: ["endMonth"],
    })
    .refine((data) => data.isRecurring || data.endMonth !== undefined, {
      message: "Informe o mês final ou marque como recorrente.",
      path: ["endMonth"],
    })
    .refine(
      (data) =>
        data.isRecurring ||
        data.endMonth === undefined ||
        data.endMonth >= data.startMonth,
      {
        message: "Mês final não pode ser antes do mês inicial.",
        path: ["endMonth"],
      },
    );

  static deleteSchema = z.object({
    recurringAccountId: z.string().min(1, "recurringAccountId obrigatório"),
  });
}
