import { logger } from "firebase-functions";

import { AccountRepository } from "../repositories/account.repository";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";
import { IntegrationSettingsRepository } from "../repositories/integration-settings.repository";
import { SubcategoryRepository } from "../repositories/subcategory.repository";
import { TransactionRepository } from "../repositories/transaction.repository";
import { AsaasClientService } from "./asaas-client.service";

const ASAAS_IMPORT_SUBCATEGORY = {
  category: "receitaVariavel" as const,
  name: "Recebimentos Asaas",
};

/** Horizonte padrão de uma importação manual sem `startDate` explícito. */
const DEFAULT_BACKFILL_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ImportAsaasTransactionsResult {
  imported: number;
  skipped: number;
  total: number;
}

function toDateParam(millis: number): string {
  return new Date(millis).toISOString().slice(0, 10);
}

/** `item.date` vem como `"YYYY-MM-DD"` — meio-dia UTC, mesma convenção de `dueDateForMonth`. */
function parseAsaasDate(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day, 12);
}

function fallbackDescription(type: string): string {
  return `Lançamento Asaas (${type})`;
}

/**
 * Importa as entradas (`value > 0`) do extrato financeiro Asaas (`GET /v3/financialTransactions`)
 * pra `finance_transactions`, deduplicando por `externalId` (`asaas:<id>`) — reprocessar uma
 * janela sobreposta é seguro. Compartilhada pelo handler manual (`importAsaasTransactions`) e
 * pelo scheduler horário (`importAsaasTransactions.scheduler`).
 */
export async function importAsaasFinancialTransactions(
  range?: { startDate: number; finishDate: number },
): Promise<ImportAsaasTransactionsResult> {
  const empty: ImportAsaasTransactionsResult = {
    imported: 0,
    skipped: 0,
    total: 0,
  };

  if (!process.env.ASAAS_API_KEY) {
    logger.warn(
      "importAsaasFinancialTransactions: ASAAS_API_KEY não configurada, pulando",
    );
    return empty;
  }

  const [{ environment }, generalSettings] = await Promise.all([
    IntegrationSettingsRepository.getEnvironment("asaas"),
    FinanceSettingsRepository.getGeneral(),
  ]);
  if (!environment) {
    logger.warn(
      "importAsaasFinancialTransactions: ambiente Asaas não configurado (Configurações → Integrações), pulando",
    );
    return empty;
  }
  if (!generalSettings.defaultAsaasAccountId) {
    logger.warn(
      "importAsaasFinancialTransactions: sem conta padrão configurada (Configurações → Financeiro), pulando",
    );
    return empty;
  }

  const account = await AccountRepository.getById(
    generalSettings.defaultAsaasAccountId,
  ).catch(() => undefined);
  if (!account) {
    logger.warn(
      "importAsaasFinancialTransactions: conta padrão configurada não existe mais",
      { accountId: generalSettings.defaultAsaasAccountId },
    );
    return empty;
  }

  const finishMs = range?.finishDate ?? Date.now();
  const startMs = range?.startDate ?? finishMs - DEFAULT_BACKFILL_DAYS * DAY_MS;

  const items = await AsaasClientService.listFinancialTransactions(environment, {
    startDate: toDateParam(startMs),
    finishDate: toDateParam(finishMs),
  });
  const incoming = items.filter((item) => item.value > 0);
  if (incoming.length === 0) {
    return empty;
  }

  const subcategory = await SubcategoryRepository.findOrCreate(
    ASAAS_IMPORT_SUBCATEGORY.category,
    ASAAS_IMPORT_SUBCATEGORY.name,
  );

  let imported = 0;
  let skipped = 0;

  for (const item of incoming) {
    const externalId = `asaas:${item.id}`;
    const existing = await TransactionRepository.findByExternalId(externalId);
    if (existing) {
      skipped += 1;
      continue;
    }

    const occurredAt = parseAsaasDate(item.date);
    await TransactionRepository.save({
      type: "entrada",
      status: "realizado",
      category: subcategory.categoryType,
      subcategoryId: subcategory.subcategoryId,
      subcategoryName: subcategory.name,
      amount: item.value,
      // Extrato não tem forma de pagamento — transferência é o padrão razoável pra um
      // lançamento já consumado; editável depois, se preciso (mesmo racional do pró-labore).
      paymentMethod: "transferencia",
      accountId: account.accountId,
      accountName: account.name,
      dueDate: occurredAt,
      accrualDate: occurredAt,
      paidDate: occurredAt,
      description: item.description || fallbackDescription(item.type),
      externalId,
      origin: "asaas",
      createdBy: "system:asaas-import",
    });
    imported += 1;
  }

  logger.info("importAsaasFinancialTransactions: concluído", {
    imported,
    skipped,
    total: incoming.length,
  });

  return { imported, skipped, total: incoming.length };
}
