import { onSchedule } from "firebase-functions/scheduler";

import { importAsaasFinancialTransactions } from "../services/asaas-import.service";

/** Janela de retrocesso de cada execução agendada — curta e sobreposta de propósito: sem cursor persistido, o dedup por `externalId` torna reprocessar seguro e auto-recuperável se um run falhar. */
const SCHEDULED_WINDOW_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Roda a cada hora e importa as entradas dos últimos `SCHEDULED_WINDOW_DAYS` dias do extrato
 * Asaas — mesma lógica do botão manual "Importar do Asaas" (Configurações → Integrações).
 */
export const importAsaasTransactions = onSchedule(
  { schedule: "0 * * * *", timeZone: "America/Sao_Paulo" },
  async () => {
    const finishDate = Date.now();
    const startDate = finishDate - SCHEDULED_WINDOW_DAYS * DAY_MS;
    await importAsaasFinancialTransactions({ startDate, finishDate });
  },
);
