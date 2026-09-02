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

/** Conta de anúncio concedida pelo usuário no seletor nativo da Meta (Facebook Login for Business) ao conectar. */
export interface FacebookAdAccountIntegration {
  adAccountId: string;
  name: string;
  currency: string;
  balance: number;
  accountStatus: number;
}

export interface FacebookAdsIntegration {
  connected: boolean;
  fbUserId: string;
  fbUserName: string;
  pages: FacebookPageIntegration[];
  adAccounts: FacebookAdAccountIntegration[];
  selectedAdAccountId: string | null;
  adAccountsFetchFailed: boolean;
  connectedBy: string;
  connectedAt: number;
  updatedAt: number;
}
