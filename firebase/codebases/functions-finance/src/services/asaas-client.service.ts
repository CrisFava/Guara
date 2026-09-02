import type { IntegrationEnvironment } from "../types/integration-settings.document";

const ASAAS_BASE_URL: Record<IntegrationEnvironment, string> = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  production: "https://api.asaas.com/v3",
};

/** Trava de segurança contra paginação sem fim — cada página tem até 100 itens (limite da API). */
const MAX_PAGES = 50;
const PAGE_LIMIT = 100;

export interface AsaasFinancialTransaction {
  id: string;
  value: number;
  type: string;
  date: string;
  description?: string;
}

interface AsaasFinancialTransactionsResponse {
  hasMore: boolean;
  data: AsaasFinancialTransaction[];
}

/** Lê o extrato financeiro (`/v3/financialTransactions`) da conta digital Asaas. Chave vem de `ASAAS_API_KEY` (.env), nunca do Firestore. */
export class AsaasClientService {
  static async listFinancialTransactions(
    environment: IntegrationEnvironment,
    params: { startDate: string; finishDate: string },
  ): Promise<AsaasFinancialTransaction[]> {
    const apiKey = process.env.ASAAS_API_KEY;
    if (!apiKey) {
      throw new Error("ASAAS_API_KEY não configurada.");
    }

    const results: AsaasFinancialTransaction[] = [];
    let offset = 0;
    let hasMore = true;
    let pages = 0;

    while (hasMore && pages < MAX_PAGES) {
      const url = new URL(`${ASAAS_BASE_URL[environment]}/financialTransactions`);
      url.searchParams.set("startDate", params.startDate);
      url.searchParams.set("finishDate", params.finishDate);
      url.searchParams.set("offset", String(offset));
      url.searchParams.set("limit", String(PAGE_LIMIT));

      const res = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "active-intelligence-admin/1.0",
          access_token: apiKey,
        },
      });
      if (!res.ok) {
        throw new Error(
          `Asaas /financialTransactions falhou (${res.status}): ${await res.text()}`,
        );
      }

      const body = (await res.json()) as AsaasFinancialTransactionsResponse;
      results.push(...body.data);
      hasMore = body.hasMore;
      offset += PAGE_LIMIT;
      pages += 1;
    }

    return results;
  }
}
