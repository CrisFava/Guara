import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";
import type { CallableRequest } from "firebase-functions/https";

const mockRequireCompanyAccess = vi.fn();

vi.mock("functions-shared", () => ({
  onCallHandler: (fn: (req: CallableRequest) => unknown) => fn,
  requireCompanyAccess: mockRequireCompanyAccess,
}));

const mockUnsubscribePageFromLeadgen = vi.fn();

vi.mock("../../src/services/facebook-graph.service", () => ({
  FacebookGraphService: {
    unsubscribePageFromLeadgen: mockUnsubscribePageFromLeadgen,
  },
}));

const mockGetTokens = vi.fn();
const mockDeleteSecret = vi.fn();

vi.mock("../../src/repositories/meta-secret.repository", () => ({
  MetaSecretRepository: {
    getTokens: mockGetTokens,
    deleteSecret: mockDeleteSecret,
  },
}));

const mockDisconnect = vi.fn();

vi.mock("../../src/repositories/facebook-ads-integration.repository", () => ({
  FacebookAdsIntegrationRepository: { disconnect: mockDisconnect },
}));

const mockDeleteAllInsights = vi.fn();

vi.mock("../../src/repositories/facebook-ads-insights.repository", () => ({
  FacebookAdsInsightsRepository: { deleteAll: mockDeleteAllInsights },
}));

const { disconnectFacebookAdsHandler } = await import(
  "../../src/handlers/disconnectFacebookAds"
);

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";
const UID = "uid-a8f3c1d2e5b6";
const SECRET_REF = `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`;

function buildRequest(data: unknown): CallableRequest {
  return { data } as CallableRequest;
}

describe("disconnectFacebookAdsHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCompanyAccess.mockReturnValue({ uid: UID, companyId: COMPANY_ID });
    mockDeleteAllInsights.mockResolvedValue(undefined);
  });

  it("rejeita quando companyId não é enviado", async () => {
    await expect(
      disconnectFacebookAdsHandler(buildRequest({})),
    ).rejects.toThrow(HttpsError);
    expect(mockDisconnect).not.toHaveBeenCalled();
  });

  it("propaga o erro de permissão sem chamar o repositório", async () => {
    mockRequireCompanyAccess.mockImplementation(() => {
      throw new HttpsError(
        "permission-denied",
        "Você não tem acesso às integrações da empresa.",
      );
    });

    await expect(
      disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID })),
    ).rejects.toThrow("Você não tem acesso às integrações da empresa.");
    expect(mockDisconnect).not.toHaveBeenCalled();
  });

  it("não faz nada quando a empresa não tinha integração conectada, mas ainda limpa o cache de insights", async () => {
    mockDisconnect.mockResolvedValueOnce(null);

    await disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID }));

    expect(mockGetTokens).not.toHaveBeenCalled();
    expect(mockDeleteSecret).not.toHaveBeenCalled();
    expect(mockDeleteAllInsights).toHaveBeenCalledWith(COMPANY_ID);
  });

  it("desinscreve cada página do webhook e remove o secret no caminho feliz", async () => {
    mockDisconnect.mockResolvedValueOnce({
      secretRef: SECRET_REF,
      pages: [
        { pageId: "102934857612345", pageName: "Página A", subscribed: true, forms: [] },
        { pageId: "108273645910238", pageName: "Página B", subscribed: true, forms: [] },
      ],
    });
    mockGetTokens.mockResolvedValueOnce({
      userToken: "user-token",
      pageTokens: {
        "102934857612345": "PAGE-TOKEN-A",
        "108273645910238": "PAGE-TOKEN-B",
      },
    });
    mockUnsubscribePageFromLeadgen.mockResolvedValue(undefined);

    await disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID }));

    expect(mockUnsubscribePageFromLeadgen).toHaveBeenCalledWith(
      "102934857612345",
      "PAGE-TOKEN-A",
    );
    expect(mockUnsubscribePageFromLeadgen).toHaveBeenCalledWith(
      "108273645910238",
      "PAGE-TOKEN-B",
    );
    expect(mockDeleteSecret).toHaveBeenCalledWith(SECRET_REF);
    expect(mockDeleteAllInsights).toHaveBeenCalledWith(COMPANY_ID);
  });

  it("não derruba a desconexão se limpar o cache de insights falhar", async () => {
    mockDisconnect.mockResolvedValueOnce({ secretRef: SECRET_REF, pages: [] });
    mockGetTokens.mockResolvedValueOnce({ userToken: "user-token", pageTokens: {} });
    mockDeleteAllInsights.mockRejectedValueOnce(new Error("falhou"));

    await expect(
      disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID })),
    ).resolves.toBeUndefined();
  });

  it("ainda remove o secret mesmo se desinscrever uma página falhar", async () => {
    mockDisconnect.mockResolvedValueOnce({
      secretRef: SECRET_REF,
      pages: [
        { pageId: "102934857612345", pageName: "Página A", subscribed: true, forms: [] },
      ],
    });
    mockGetTokens.mockResolvedValueOnce({
      userToken: "user-token",
      pageTokens: { "102934857612345": "PAGE-TOKEN-A" },
    });
    mockUnsubscribePageFromLeadgen.mockRejectedValueOnce(new Error("falhou"));

    await disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID }));

    expect(mockDeleteSecret).toHaveBeenCalledWith(SECRET_REF);
  });

  it("ainda remove o secret mesmo se ler os tokens falhar", async () => {
    mockDisconnect.mockResolvedValueOnce({
      secretRef: SECRET_REF,
      pages: [
        { pageId: "102934857612345", pageName: "Página A", subscribed: true, forms: [] },
      ],
    });
    mockGetTokens.mockRejectedValueOnce(new Error("secret sumiu"));

    await disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID }));

    expect(mockUnsubscribePageFromLeadgen).not.toHaveBeenCalled();
    expect(mockDeleteSecret).toHaveBeenCalledWith(SECRET_REF);
  });

  it("não derruba a desconexão se remover o secret falhar", async () => {
    mockDisconnect.mockResolvedValueOnce({ secretRef: SECRET_REF, pages: [] });
    mockGetTokens.mockResolvedValueOnce({ userToken: "user-token", pageTokens: {} });
    mockDeleteSecret.mockRejectedValueOnce(new Error("falhou"));

    await expect(
      disconnectFacebookAdsHandler(buildRequest({ companyId: COMPANY_ID })),
    ).resolves.toBeUndefined();
  });
});
