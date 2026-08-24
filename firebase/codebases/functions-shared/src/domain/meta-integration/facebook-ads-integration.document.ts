import { Timestamp } from "firebase-admin/firestore";

export interface FacebookLeadFormMapping {
  formId: string;
  formName: string;
  funnelId: string;
  originId: string;
  tagIds: string[];
  active: boolean;
}

export interface FacebookPageIntegration {
  pageId: string;
  pageName: string;
  subscribed: boolean;
  forms: FacebookLeadFormMapping[];
}

/**
 * Uma conta de anúncio da Marketing API que a empresa concedeu acesso pelo
 * seletor nativo da Meta (Facebook Login for Business, `config_id`) no
 * momento da conexão. Quando há mais de uma, o dashboard de marketing pede
 * pra empresa escolher qual delas fica em `selectedAdAccountId`.
 */
export interface FacebookAdAccountIntegration {
  /** Id no formato `act_XXXXX` — já vem assim da Graph API, não precisa montar. */
  adAccountId: string;
  name: string;
  currency: string;
  /** Já convertido de centavos (Meta manda em centavos) pra unidade da moeda. */
  balance: number;
  /** `account_status` cru da Graph API (1 = ativa; ver Marketing API docs pros demais valores). */
  accountStatus: number;
}

/** Firestore: `companies/{companyId}/integration_settings/facebookAds` — documento fixo, não tem lista. */
export interface FacebookAdsIntegrationDocument {
  companyId: string;
  connected: boolean;
  /** Business Manager que concedeu o acesso (token é de sistema, não de usuário pessoal). */
  fbUserId: string;
  /** Nome do Business Manager. */
  fbUserName: string;
  /** Nome do segredo no Secret Manager onde ficam os tokens. O token nunca é salvo no Firestore. */
  secretRef: string;
  pages: FacebookPageIntegration[];
  /** Ausente em documentos criados antes dessa feature — trate como `[]`. */
  adAccounts?: FacebookAdAccountIntegration[];
  /** Conta de anúncios que alimenta o dashboard de marketing — auto-selecionada na conexão quando há exatamente uma. */
  selectedAdAccountId?: string | null;
  /** true = a última tentativa de listar contas de anúncios falhou (provavelmente falta o escopo ads_read) — distingue de "conectado, mas com 0 contas de anúncios de fato". */
  adAccountsFetchFailed?: boolean;
  connectedBy: string;
  connectedAt: Timestamp;
  updatedAt: Timestamp;
}

/** Firestore: `facebook_page_links/{pageId}` (top-level) — resolve pageId -> companyId pro webhook de leads. */
export interface FacebookPageLinkDocument {
  companyId: string;
}
