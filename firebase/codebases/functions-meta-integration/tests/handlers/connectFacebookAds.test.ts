import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";
import type { CallableRequest } from "firebase-functions/https";

const mockRequireCompanyAccess = vi.fn();

vi.mock("functions-shared", () => ({
  onCallHandler: (fn: (req: CallableRequest) => unknown) => fn,
  requireCompanyAccess: mockRequireCompanyAccess,
}));

const mockExchangeCodeForSystemUserToken = vi.fn();
const mockGetBusinessInfo = vi.fn();
const mockListPages = vi.fn();
const mockListAdAccounts = vi.fn();
const mockSubscribePageToLeadgen = vi.fn();

vi.mock("../../src/services/facebook-graph.service", () => ({
  FacebookGraphService: {
    exchangeCodeForSystemUserToken: mockExchangeCodeForSystemUserToken,
    getBusinessInfo: mockGetBusinessInfo,
    listPages: mockListPages,
    listAdAccounts: mockListAdAccounts,
    subscribePageToLeadgen: mockSubscribePageToLeadgen,
  },
}));

const mockSaveTokens = vi.fn();

vi.mock("../../src/repositories/meta-secret.repository", () => ({
  MetaSecretRepository: { saveTokens: mockSaveTokens },
}));

const mockSave = vi.fn();

vi.mock("../../src/repositories/facebook-ads-integration.repository", () => ({
  FacebookAdsIntegrationRepository: { save: mockSave },
}));

const mockSyncCompany = vi.fn();

vi.mock("../../src/services/facebook-ads-sync.service", () => ({
  FacebookAdsSyncService: { syncCompany: mockSyncCompany },
}));

const { connectFacebookAdsHandler } =
  await import("../../src/handlers/connectFacebookAds");

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";
const UID = "uid-a8f3c1d2e5b6";
const AUTH_CODE = "AQD-authorization-code-abc123";
const SYSTEM_USER_TOKEN =
  "EAAG7ZBZC9ZBZBQoBASystemUserTokenZAqZBoZBZCZAZBqZBoZBZCZAZBq";

function buildRequest(data: unknown): CallableRequest {
  return { data } as CallableRequest;
}

describe("connectFacebookAdsHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCompanyAccess.mockReturnValue({
      uid: UID,
      companyId: COMPANY_ID,
    });
  });

  it("rejeita quando companyId/code não são enviados", async () => {
    await expect(connectFacebookAdsHandler(buildRequest({}))).rejects.toThrow(
      HttpsError,
    );
    expect(mockRequireCompanyAccess).not.toHaveBeenCalled();
  });

  it("propaga o erro de permissão sem chamar a Graph API", async () => {
    mockRequireCompanyAccess.mockImplementation(() => {
      throw new HttpsError(
        "permission-denied",
        "Você não tem acesso às integrações da empresa.",
      );
    });

    await expect(
      connectFacebookAdsHandler(
        buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
      ),
    ).rejects.toThrow("Você não tem acesso às integrações da empresa.");
    expect(mockExchangeCodeForSystemUserToken).not.toHaveBeenCalled();
  });

  it("troca o code, lê business/páginas/contas de anúncio, inscreve as páginas no webhook e salva a integração no caminho feliz", async () => {
    mockExchangeCodeForSystemUserToken.mockResolvedValueOnce(SYSTEM_USER_TOKEN);
    mockGetBusinessInfo.mockResolvedValueOnce({
      businessId: "998877665544332",
      businessName: "Imobiliária Vista Alegre Ltda",
    });
    mockListPages.mockResolvedValueOnce([
      {
        id: "102934857612345",
        name: "Imobiliária Vista Alegre",
        access_token: "PAGE-TOKEN-102934857612345",
      },
    ]);
    mockListAdAccounts.mockResolvedValueOnce([
      {
        id: "act_123456789",
        name: "Conta Principal",
        currency: "BRL",
        balance: "150050",
        account_status: 1,
      },
    ]);
    mockSubscribePageToLeadgen.mockResolvedValueOnce(undefined);
    mockSaveTokens.mockResolvedValueOnce(
      `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`,
    );
    const savedDTO = {
      connected: true,
      fbUserId: "998877665544332",
      fbUserName: "Imobiliária Vista Alegre Ltda",
      pages: [
        {
          pageId: "102934857612345",
          pageName: "Imobiliária Vista Alegre",
          subscribed: true,
          forms: [],
        },
      ],
      adAccounts: [
        {
          adAccountId: "act_123456789",
          name: "Conta Principal",
          currency: "BRL",
          balance: 1500.5,
          accountStatus: 1,
        },
      ],
      selectedAdAccountId: "act_123456789",
      adAccountsFetchFailed: false,
      connectedBy: UID,
      connectedAt: 1755043200000,
      updatedAt: 1755043200000,
    };
    mockSave.mockResolvedValueOnce(savedDTO);
    mockSyncCompany.mockResolvedValueOnce(undefined);

    const result = await connectFacebookAdsHandler(
      buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
    );

    expect(result).toEqual(savedDTO);
    expect(mockExchangeCodeForSystemUserToken).toHaveBeenCalledWith(AUTH_CODE);
    expect(mockGetBusinessInfo).toHaveBeenCalledWith(SYSTEM_USER_TOKEN);
    expect(mockListPages).toHaveBeenCalledWith(SYSTEM_USER_TOKEN);
    expect(mockListAdAccounts).toHaveBeenCalledWith(SYSTEM_USER_TOKEN);
    expect(mockSubscribePageToLeadgen).toHaveBeenCalledWith(
      "102934857612345",
      "PAGE-TOKEN-102934857612345",
    );
    expect(mockSaveTokens).toHaveBeenCalledWith(COMPANY_ID, {
      userToken: SYSTEM_USER_TOKEN,
      pageTokens: { "102934857612345": "PAGE-TOKEN-102934857612345" },
    });
    expect(mockSave).toHaveBeenCalledWith(COMPANY_ID, UID, {
      fbUserId: "998877665544332",
      fbUserName: "Imobiliária Vista Alegre Ltda",
      secretRef: `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`,
      pages: [
        {
          pageId: "102934857612345",
          pageName: "Imobiliária Vista Alegre",
          subscribed: true,
          forms: [],
        },
      ],
      adAccounts: [
        {
          adAccountId: "act_123456789",
          name: "Conta Principal",
          currency: "BRL",
          balance: 1500.5,
          accountStatus: 1,
        },
      ],
      selectedAdAccountId: "act_123456789",
      adAccountsFetchFailed: false,
    });
    // Auto-selecionou (só uma conta) — dispara o backfill inicial de 90 dias.
    expect(mockSyncCompany).toHaveBeenCalledWith(COMPANY_ID, 90);
  });

  it("com mais de uma conta de anúncios, não auto-seleciona e não dispara o backfill", async () => {
    mockExchangeCodeForSystemUserToken.mockResolvedValueOnce(SYSTEM_USER_TOKEN);
    mockGetBusinessInfo.mockResolvedValueOnce({
      businessId: "998877665544332",
      businessName: "Imobiliária Vista Alegre Ltda",
    });
    mockListPages.mockResolvedValueOnce([]);
    mockListAdAccounts.mockResolvedValueOnce([
      {
        id: "act_111",
        name: "Conta 1",
        currency: "BRL",
        balance: "0",
        account_status: 1,
      },
      {
        id: "act_222",
        name: "Conta 2",
        currency: "BRL",
        balance: "0",
        account_status: 1,
      },
    ]);
    mockSaveTokens.mockResolvedValueOnce(
      `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`,
    );
    mockSave.mockResolvedValueOnce({});

    await connectFacebookAdsHandler(
      buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
    );

    expect(mockSave).toHaveBeenCalledWith(
      COMPANY_ID,
      UID,
      expect.objectContaining({ selectedAdAccountId: null }),
    );
    expect(mockSyncCompany).not.toHaveBeenCalled();
  });

  it("isola falha ao listar contas de anúncios (ex: sem escopo ads_read) sem derrubar a conexão", async () => {
    mockExchangeCodeForSystemUserToken.mockResolvedValueOnce(SYSTEM_USER_TOKEN);
    mockGetBusinessInfo.mockResolvedValueOnce({
      businessId: "998877665544332",
      businessName: "Imobiliária Vista Alegre Ltda",
    });
    mockListPages.mockResolvedValueOnce([]);
    mockListAdAccounts.mockRejectedValueOnce(
      new Error("Graph API /me/adaccounts falhou (403): Missing ads_read permission."),
    );
    mockSaveTokens.mockResolvedValueOnce(
      `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`,
    );
    mockSave.mockResolvedValueOnce({});

    await connectFacebookAdsHandler(
      buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
    );

    expect(mockSave).toHaveBeenCalledWith(
      COMPANY_ID,
      UID,
      expect.objectContaining({
        adAccounts: [],
        selectedAdAccountId: null,
        adAccountsFetchFailed: true,
      }),
    );
    expect(mockSyncCompany).not.toHaveBeenCalled();
  });

  it("mantém subscribed=false só pra página cuja inscrição no webhook falhou, sem derrubar a conexão", async () => {
    mockExchangeCodeForSystemUserToken.mockResolvedValueOnce(SYSTEM_USER_TOKEN);
    mockGetBusinessInfo.mockResolvedValueOnce({
      businessId: "998877665544332",
      businessName: "Imobiliária Vista Alegre Ltda",
    });
    mockListPages.mockResolvedValueOnce([
      {
        id: "102934857612345",
        name: "Imobiliária Vista Alegre",
        access_token: "PAGE-TOKEN-102934857612345",
      },
    ]);
    mockListAdAccounts.mockResolvedValueOnce([]);
    mockSubscribePageToLeadgen.mockRejectedValueOnce(
      new Error("Graph API /102934857612345/subscribed_apps falhou (400)"),
    );
    mockSaveTokens.mockResolvedValueOnce(
      `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`,
    );
    mockSave.mockResolvedValueOnce({});

    await connectFacebookAdsHandler(
      buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
    );

    expect(mockSave).toHaveBeenCalledWith(
      COMPANY_ID,
      UID,
      expect.objectContaining({
        pages: [
          {
            pageId: "102934857612345",
            pageName: "Imobiliária Vista Alegre",
            subscribed: false,
            forms: [],
          },
        ],
      }),
    );
  });

  it("converte falha da Graph API em failed-precondition sem guardar nenhum secret", async () => {
    mockExchangeCodeForSystemUserToken.mockRejectedValueOnce(
      new Error(
        "Graph API /oauth/access_token falhou (400): invalid verification code format",
      ),
    );

    await expect(
      connectFacebookAdsHandler(
        buildRequest({ companyId: COMPANY_ID, code: AUTH_CODE }),
      ),
    ).rejects.toThrow(
      "Não foi possível conectar com o Facebook. Tente novamente.",
    );
    expect(mockSaveTokens).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
