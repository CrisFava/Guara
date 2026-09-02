const GRAPH_API_VERSION = "v23.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

export interface FacebookBusinessInfo {
  businessId: string;
  businessName: string;
}

interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
}

export interface FacebookAdAccountRaw {
  /** Já vem no formato `act_XXXXX`. */
  id: string;
  name: string;
  currency: string;
  /** String com o valor em centavos (Meta manda em centavos, não em unidade da moeda). */
  balance: string;
  account_status: number;
}

export interface FacebookLeadFieldData {
  name: string;
  values: string[];
}

export interface FacebookLeadData {
  id: string;
  fieldData: FacebookLeadFieldData[];
}

export interface FacebookAdAccountSummary {
  balance: number | null;
  amountSpent: number | null;
  currency: string;
  spendCap: number | null;
}

export interface FacebookCampaignRaw {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective?: string;
}

export interface FacebookInsightAction {
  action_type: string;
  value: string;
}

export interface FacebookDailyInsightRow {
  campaign_id: string;
  campaign_name: string;
  spend: string;
  actions?: FacebookInsightAction[];
  date_start: string;
}

/** Máximo de páginas seguidas via `paging.next` — trava de segurança contra paginação sem fim. */
const MAX_GRAPH_PAGES = 50;

async function graphGet<T>(
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Graph API ${path} falhou (${res.status}): ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

/** Segue `paging.next` até esgotar — a Graph API pagina listas (`/me/accounts`, `/me/adaccounts`) em ~25 itens por página por padrão. */
async function graphGetPaginated<T>(
  path: string,
  params: Record<string, string>,
): Promise<T[]> {
  const results: T[] = [];
  let url: URL | null = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  let pages = 0;
  while (url && pages < MAX_GRAPH_PAGES) {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Graph API ${path} falhou (${res.status}): ${await res.text()}`);
    }
    const body = (await res.json()) as { data: T[]; paging?: { next?: string } };
    results.push(...body.data);
    url = body.paging?.next ? new URL(body.paging.next) : null;
    pages += 1;
  }
  return results;
}

async function graphPost<T>(
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const res = await fetch(url, { method: "POST" });
  if (!res.ok) {
    throw new Error(`Graph API ${path} falhou (${res.status}): ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

/** Troca/lê dados do Facebook via Graph API. App ID/Secret vêm de FACEBOOK_APP_ID/FACEBOOK_APP_SECRET (.env). */
export class FacebookGraphService {
  /**
   * Troca o `code` que o FB.login() devolveu (Facebook Login for Business,
   * `response_type: "code"`) por um Business Integration System User Access
   * Token. Sem `grant_type`/`fb_exchange_token` — é uma troca direta, e o
   * token resultante não expira por padrão (diferente do fluxo antigo de
   * token de usuário de curta duração).
   */
  static async exchangeCodeForSystemUserToken(code: string): Promise<string> {
    const body = await graphGet<{ access_token: string }>("/oauth/access_token", {
      client_id: process.env.FACEBOOK_APP_ID ?? "",
      client_secret: process.env.FACEBOOK_APP_SECRET ?? "",
      code,
    });
    return body.access_token;
  }

  /**
   * Um token de sistema não representa uma pessoa — `/me` só devolve
   * `client_business_id` (o Business Manager que concedeu o acesso). Busca
   * o nome desse Business separadamente pra exibir na tela de integrações.
   */
  static async getBusinessInfo(accessToken: string): Promise<FacebookBusinessInfo> {
    const me = await graphGet<{ client_business_id: string }>("/me", {
      fields: "client_business_id",
      access_token: accessToken,
    });
    const business = await graphGet<{ name: string }>(`/${me.client_business_id}`, {
      fields: "name",
      access_token: accessToken,
    });
    return { businessId: me.client_business_id, businessName: business.name };
  }

  /** access_token de cada página vem já pronto pra uso (é de longa duração como o token de sistema que o gerou). */
  static async listPages(accessToken: string): Promise<FacebookPage[]> {
    return graphGetPaginated<FacebookPage>("/me/accounts", {
      fields: "id,name,access_token",
      access_token: accessToken,
    });
  }

  /** Inscreve a página (com o token DELA, não o de usuário) pra receber os webhooks de leadgen do app. */
  static async subscribePageToLeadgen(
    pageId: string,
    pageAccessToken: string,
  ): Promise<void> {
    await graphPost(`/${pageId}/subscribed_apps`, {
      subscribed_fields: "leadgen",
      access_token: pageAccessToken,
    });
  }

  static async unsubscribePageFromLeadgen(
    pageId: string,
    pageAccessToken: string,
  ): Promise<void> {
    const url = new URL(`${GRAPH_API_BASE}/${pageId}/subscribed_apps`);
    url.searchParams.set("access_token", pageAccessToken);

    const res = await fetch(url, { method: "DELETE" });
    if (!res.ok) {
      throw new Error(
        `Graph API /${pageId}/subscribed_apps falhou (${res.status}): ${await res.text()}`,
      );
    }
  }

  /** Contas de anúncio (Marketing API) que o usuário do token enxerga — exige `ads_read`/`ads_management` no login. */
  static async listAdAccounts(accessToken: string): Promise<FacebookAdAccountRaw[]> {
    return graphGetPaginated<FacebookAdAccountRaw>("/me/adaccounts", {
      fields: "id,name,currency,balance,account_status",
      access_token: accessToken,
    });
  }

  /** `balance`/`amount_spent`/`spend_cap` voltam da Graph API em centavos (unidade menor da moeda) — convertidos aqui pra unidade cheia. */
  static async getAdAccountSummary(
    adAccountId: string,
    accessToken: string,
  ): Promise<FacebookAdAccountSummary> {
    const body = await graphGet<{
      balance?: string;
      amount_spent?: string;
      currency: string;
      spend_cap?: string;
    }>(`/${adAccountId}`, {
      fields: "balance,amount_spent,currency,spend_cap",
      access_token: accessToken,
    });

    const toUnits = (raw?: string): number | null =>
      raw === undefined ? null : Number(raw) / 100;

    return {
      balance: toUnits(body.balance),
      amountSpent: toUnits(body.amount_spent),
      currency: body.currency,
      spendCap: toUnits(body.spend_cap),
    };
  }

  /** Exclui campanhas DELETED/ARCHIVED direto na Graph API pra não inflar payload em contas antigas. */
  static async listCampaigns(
    adAccountId: string,
    accessToken: string,
  ): Promise<FacebookCampaignRaw[]> {
    return graphGetPaginated<FacebookCampaignRaw>(`/${adAccountId}/campaigns`, {
      fields: "id,name,status,effective_status,objective",
      filtering: JSON.stringify([
        { field: "effective_status", operator: "NOT_IN", value: ["DELETED", "ARCHIVED"] },
      ]),
      access_token: accessToken,
    });
  }

  /** Uma chamada cobre todas as campanhas do período (level=campaign) — não é uma chamada por campanha. */
  static async getDailyInsights(
    adAccountId: string,
    accessToken: string,
    since: string,
    until: string,
  ): Promise<FacebookDailyInsightRow[]> {
    return graphGetPaginated<FacebookDailyInsightRow>(`/${adAccountId}/insights`, {
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: "campaign_id,campaign_name,spend,actions,date_start",
      access_token: accessToken,
    });
  }

  /** Busca os dados de um lead de Lead Ads a partir do leadgen_id recebido no webhook. */
  static async getLeadData(
    leadgenId: string,
    pageAccessToken: string,
  ): Promise<FacebookLeadData> {
    const body = await graphGet<{
      id: string;
      field_data: FacebookLeadFieldData[];
    }>(`/${leadgenId}`, {
      fields: "field_data",
      access_token: pageAccessToken,
    });
    return { id: body.id, fieldData: body.field_data };
  }
}
