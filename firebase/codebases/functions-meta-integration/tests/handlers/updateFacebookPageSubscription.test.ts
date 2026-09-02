import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";
import type { CallableRequest } from "firebase-functions/https";

const mockRequireCompanyAccess = vi.fn();

vi.mock("functions-shared", () => ({
  onCallHandler: (fn: (req: CallableRequest) => unknown) => fn,
  requireCompanyAccess: mockRequireCompanyAccess,
}));

const mockSubscribePageToLeadgen = vi.fn();
const mockUnsubscribePageFromLeadgen = vi.fn();

vi.mock("../../src/services/facebook-graph.service", () => ({
  FacebookGraphService: {
    subscribePageToLeadgen: mockSubscribePageToLeadgen,
    unsubscribePageFromLeadgen: mockUnsubscribePageFromLeadgen,
  },
}));

const mockGetTokens = vi.fn();

vi.mock("../../src/repositories/meta-secret.repository", () => ({
  MetaSecretRepository: { getTokens: mockGetTokens },
}));

const mockGetDocument = vi.fn();
const mockUpdatePageSubscription = vi.fn();

vi.mock("../../src/repositories/facebook-ads-integration.repository", () => ({
  FacebookAdsIntegrationRepository: {
    getDocument: mockGetDocument,
    updatePageSubscription: mockUpdatePageSubscription,
  },
}));

const { updateFacebookPageSubscriptionHandler } = await import(
  "../../src/handlers/updateFacebookPageSubscription"
);

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";
const UID = "uid-a8f3c1d2e5b6";
const PAGE_ID = "102934857612345";
const SECRET_REF = `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`;

function buildRequest(data: unknown): CallableRequest {
  return { data } as CallableRequest;
}

function integrationWithPage(subscribed: boolean) {
  return {
    companyId: COMPANY_ID,
    connected: true,
    fbUserId: "fb-user",
    fbUserName: "Fulano",
    secretRef: SECRET_REF,
    pages: [{ pageId: PAGE_ID, pageName: "Página A", subscribed, forms: [] }],
    connectedBy: UID,
  };
}

describe("updateFacebookPageSubscriptionHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCompanyAccess.mockReturnValue({ uid: UID, companyId: COMPANY_ID });
  });

  it("rejeita payload inválido", async () => {
    await expect(
      updateFacebookPageSubscriptionHandler(buildRequest({ companyId: COMPANY_ID })),
    ).rejects.toThrow(HttpsError);
    expect(mockGetDocument).not.toHaveBeenCalled();
  });

  it("propaga o erro de permissão sem chamar o repositório", async () => {
    mockRequireCompanyAccess.mockImplementation(() => {
      throw new HttpsError(
        "permission-denied",
        "Você não tem acesso às integrações da empresa.",
      );
    });

    await expect(
      updateFacebookPageSubscriptionHandler(
        buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: true }),
      ),
    ).rejects.toThrow("Você não tem acesso às integrações da empresa.");
    expect(mockGetDocument).not.toHaveBeenCalled();
  });

  it("falha quando a empresa não tem integração", async () => {
    mockGetDocument.mockResolvedValueOnce(null);

    await expect(
      updateFacebookPageSubscriptionHandler(
        buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: true }),
      ),
    ).rejects.toThrow(HttpsError);
    expect(mockGetTokens).not.toHaveBeenCalled();
  });

  it("falha quando a página não existe na integração", async () => {
    mockGetDocument.mockResolvedValueOnce(integrationWithPage(false));

    await expect(
      updateFacebookPageSubscriptionHandler(
        buildRequest({ companyId: COMPANY_ID, pageId: "outro-id", subscribed: true }),
      ),
    ).rejects.toThrow(HttpsError);
    expect(mockGetTokens).not.toHaveBeenCalled();
  });

  it("falha quando não há token guardado pra essa página", async () => {
    mockGetDocument.mockResolvedValueOnce(integrationWithPage(false));
    mockGetTokens.mockResolvedValueOnce({ userToken: "u", pageTokens: {} });

    await expect(
      updateFacebookPageSubscriptionHandler(
        buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: true }),
      ),
    ).rejects.toThrow(HttpsError);
    expect(mockSubscribePageToLeadgen).not.toHaveBeenCalled();
  });

  it("inscreve a página e persiste subscribed:true no caminho feliz", async () => {
    mockGetDocument.mockResolvedValueOnce(integrationWithPage(false));
    mockGetTokens.mockResolvedValueOnce({
      userToken: "u",
      pageTokens: { [PAGE_ID]: "PAGE-TOKEN" },
    });
    mockSubscribePageToLeadgen.mockResolvedValueOnce(undefined);
    mockUpdatePageSubscription.mockResolvedValueOnce({
      connected: true,
      pages: [{ pageId: PAGE_ID, pageName: "Página A", subscribed: true, forms: [] }],
    });

    const result = await updateFacebookPageSubscriptionHandler(
      buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: true }),
    );

    expect(mockSubscribePageToLeadgen).toHaveBeenCalledWith(PAGE_ID, "PAGE-TOKEN");
    expect(mockUnsubscribePageFromLeadgen).not.toHaveBeenCalled();
    expect(mockUpdatePageSubscription).toHaveBeenCalledWith(COMPANY_ID, PAGE_ID, true);
    expect(result.pages[0].subscribed).toBe(true);
  });

  it("desinscreve a página quando subscribed:false", async () => {
    mockGetDocument.mockResolvedValueOnce(integrationWithPage(true));
    mockGetTokens.mockResolvedValueOnce({
      userToken: "u",
      pageTokens: { [PAGE_ID]: "PAGE-TOKEN" },
    });
    mockUnsubscribePageFromLeadgen.mockResolvedValueOnce(undefined);
    mockUpdatePageSubscription.mockResolvedValueOnce({
      connected: true,
      pages: [{ pageId: PAGE_ID, pageName: "Página A", subscribed: false, forms: [] }],
    });

    await updateFacebookPageSubscriptionHandler(
      buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: false }),
    );

    expect(mockUnsubscribePageFromLeadgen).toHaveBeenCalledWith(PAGE_ID, "PAGE-TOKEN");
    expect(mockSubscribePageToLeadgen).not.toHaveBeenCalled();
    expect(mockUpdatePageSubscription).toHaveBeenCalledWith(COMPANY_ID, PAGE_ID, false);
  });

  it("não persiste no Firestore se a chamada à Graph API falhar", async () => {
    mockGetDocument.mockResolvedValueOnce(integrationWithPage(false));
    mockGetTokens.mockResolvedValueOnce({
      userToken: "u",
      pageTokens: { [PAGE_ID]: "PAGE-TOKEN" },
    });
    mockSubscribePageToLeadgen.mockRejectedValueOnce(new Error("falhou"));

    await expect(
      updateFacebookPageSubscriptionHandler(
        buildRequest({ companyId: COMPANY_ID, pageId: PAGE_ID, subscribed: true }),
      ),
    ).rejects.toThrow(HttpsError);
    expect(mockUpdatePageSubscription).not.toHaveBeenCalled();
  });
});
