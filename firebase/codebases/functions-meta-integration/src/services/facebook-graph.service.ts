const GRAPH_API_VERSION = "v23.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

interface FacebookProfile {
  id: string;
  name: string;
}

interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
}

export interface FacebookLeadFieldData {
  name: string;
  values: string[];
}

export interface FacebookLeadData {
  id: string;
  fieldData: FacebookLeadFieldData[];
}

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
  static async exchangeForLongLivedToken(shortLivedToken: string): Promise<string> {
    const body = await graphGet<{ access_token: string }>("/oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: process.env.FACEBOOK_APP_ID ?? "",
      client_secret: process.env.FACEBOOK_APP_SECRET ?? "",
      fb_exchange_token: shortLivedToken,
    });
    return body.access_token;
  }

  static async getProfile(accessToken: string): Promise<FacebookProfile> {
    return graphGet<FacebookProfile>("/me", {
      fields: "id,name",
      access_token: accessToken,
    });
  }

  /** access_token de cada página vem já pronto pra uso (é de longa duração como o token de usuário que o gerou). */
  static async listPages(accessToken: string): Promise<FacebookPage[]> {
    const body = await graphGet<{ data: FacebookPage[] }>("/me/accounts", {
      fields: "id,name,access_token",
      access_token: accessToken,
    });
    return body.data;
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
