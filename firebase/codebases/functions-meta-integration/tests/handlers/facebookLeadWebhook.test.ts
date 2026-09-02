import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request } from "firebase-functions/https";
import type { Response } from "express";

const mockPageLinkGet = vi.fn();
const mockPageLinkDoc = vi.fn(() => ({ get: mockPageLinkGet }));
const mockFacebookPageLinksCollection = { doc: mockPageLinkDoc };
const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "facebook_page_links") return mockFacebookPageLinksCollection;
    throw new Error(`unexpected collection: ${name}`);
  }),
};

vi.mock("functions-shared", () => ({
  database: mockDatabase,
  onRequestHandler: (fn: (req: Request, res: Response) => unknown) => fn,
}));

const mockGetLeadData = vi.fn();

vi.mock("../../src/services/facebook-graph.service", () => ({
  FacebookGraphService: { getLeadData: mockGetLeadData },
}));

const mockGetTokens = vi.fn();

vi.mock("../../src/repositories/meta-secret.repository", () => ({
  MetaSecretRepository: { getTokens: mockGetTokens },
}));

const mockGetDocument = vi.fn();

vi.mock("../../src/repositories/facebook-ads-integration.repository", () => ({
  FacebookAdsIntegrationRepository: { getDocument: mockGetDocument },
}));

const mockGetDefaultFunnelId = vi.fn();
const mockGetDefaultOriginId = vi.fn();
const mockGetFirstColumnId = vi.fn();

vi.mock("../../src/repositories/crm-defaults.repository", () => ({
  CrmDefaultsRepository: {
    getDefaultFunnelId: mockGetDefaultFunnelId,
    getDefaultOriginId: mockGetDefaultOriginId,
    getFirstColumnId: mockGetFirstColumnId,
  },
}));

const mockExistsByExternalId = vi.fn();
const mockCreate = vi.fn();

vi.mock("../../src/repositories/lead-ingest.repository", () => ({
  LeadIngestRepository: {
    existsByExternalId: mockExistsByExternalId,
    create: mockCreate,
  },
}));

const mockVerifyFacebookSignature = vi.fn();

vi.mock("../../src/utils/verifyFacebookSignature.util", () => ({
  verifyFacebookSignature: mockVerifyFacebookSignature,
}));

const { facebookLeadWebhookHandler } = await import(
  "../../src/handlers/facebookLeadWebhook"
);

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";
const PAGE_ID = "102934857612345";
const FORM_ID = "512837465910284";
const LEADGEN_ID = "612345789012345";
const SECRET_REF = `projects/activeimob-74a7d/secrets/facebook-ads-token-${COMPANY_ID}`;
const VERIFY_TOKEN = "verify-token-abc123";

function buildRes(): Response {
  const res = {} as Response;
  res.status = vi.fn().mockReturnValue(res);
  res.send = vi.fn().mockReturnValue(res);
  res.sendStatus = vi.fn().mockReturnValue(res);
  return res;
}

function buildGetRequest(query: Record<string, string | undefined>): Request {
  return { method: "GET", query } as unknown as Request;
}

function buildPostRequest(body: unknown): Request {
  return {
    method: "POST",
    headers: { "x-hub-signature-256": "sha256=assinatura-valida" },
    rawBody: Buffer.from(JSON.stringify(body)),
    body,
  } as unknown as Request;
}

function buildLeadgenPayload(
  value: Record<string, unknown> = {},
  overrides: { field?: string } = {},
) {
  return {
    object: "page",
    entry: [
      {
        id: "entry-1",
        time: 1700000000,
        changes: [
          {
            field: overrides.field ?? "leadgen",
            value: {
              leadgen_id: LEADGEN_ID,
              page_id: PAGE_ID,
              form_id: FORM_ID,
              created_time: 1700000000,
              ...value,
            },
          },
        ],
      },
    ],
  };
}

describe("facebookLeadWebhookHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN = VERIFY_TOKEN;
    mockVerifyFacebookSignature.mockReturnValue(true);
    mockPageLinkGet.mockResolvedValue({
      exists: true,
      data: () => ({ companyId: COMPANY_ID }),
    });
    mockExistsByExternalId.mockResolvedValue(false);
    mockGetDocument.mockResolvedValue({
      secretRef: SECRET_REF,
      pages: [{ pageId: PAGE_ID, forms: [] }],
    });
    mockGetTokens.mockResolvedValue({
      userToken: "user-token",
      pageTokens: { [PAGE_ID]: "PAGE-TOKEN" },
    });
    mockGetLeadData.mockResolvedValue({
      id: LEADGEN_ID,
      fieldData: [
        { name: "full_name", values: ["Maria Souza"] },
        { name: "phone_number", values: ["+5511999998888"] },
        { name: "email", values: ["maria@example.com"] },
      ],
    });
    mockGetDefaultFunnelId.mockResolvedValue("funnel-default");
    mockGetDefaultOriginId.mockResolvedValue("origin-default");
    mockGetFirstColumnId.mockResolvedValue("column-default");
    mockCreate.mockResolvedValue("lead-novo-id");
  });

  describe("GET (handshake de verificação)", () => {
    it("ecoa o challenge quando mode=subscribe e o verify_token bate", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(
        buildGetRequest({
          "hub.mode": "subscribe",
          "hub.verify_token": VERIFY_TOKEN,
          "hub.challenge": "challenge-xyz",
        }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith("challenge-xyz");
    });

    it("responde 403 quando o verify_token não bate", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(
        buildGetRequest({
          "hub.mode": "subscribe",
          "hub.verify_token": "token-errado",
          "hub.challenge": "challenge-xyz",
        }),
        res,
      );

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(res.send).not.toHaveBeenCalled();
    });

    it("responde 403 quando hub.mode não é subscribe", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(
        buildGetRequest({
          "hub.mode": "unsubscribe",
          "hub.verify_token": VERIFY_TOKEN,
        }),
        res,
      );

      expect(res.sendStatus).toHaveBeenCalledWith(403);
    });
  });

  describe("POST (notificação de lead)", () => {
    it("responde 403 e não processa nada quando a assinatura é inválida", async () => {
      mockVerifyFacebookSignature.mockReturnValue(false);
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(mockExistsByExternalId).not.toHaveBeenCalled();
    });

    it("ignora changes que não são do campo leadgen", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(
        buildPostRequest(buildLeadgenPayload({}, { field: "outro_campo" })),
        res,
      );

      expect(mockExistsByExternalId).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("ignora reenvio do mesmo lead (dedupe por externalLeadId)", async () => {
      mockExistsByExternalId.mockResolvedValueOnce(true);
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetDocument).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("não cria lead quando a página não tem empresa vinculada", async () => {
      mockPageLinkGet.mockResolvedValueOnce({ exists: false });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockExistsByExternalId).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("não cria lead quando a empresa não tem integração ativa", async () => {
      mockGetDocument.mockResolvedValueOnce(null);
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetTokens).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("não cria lead quando não há token salvo pra essa página", async () => {
      mockGetTokens.mockResolvedValueOnce({ userToken: "user-token", pageTokens: {} });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetLeadData).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("sem mapeamento de formulário: cria o lead com funil/origem/tags padrão da empresa", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetDefaultFunnelId).toHaveBeenCalledWith(COMPANY_ID);
      expect(mockGetDefaultOriginId).toHaveBeenCalledWith(COMPANY_ID);
      expect(mockGetFirstColumnId).toHaveBeenCalledWith(COMPANY_ID, "funnel-default");
      expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, {
        funnelId: "funnel-default",
        status: "column-default",
        originId: "origin-default",
        tagIds: [],
        name: "Maria Souza",
        phone: "+5511999998888",
        email: "maria@example.com",
        externalLeadId: LEADGEN_ID,
        sourcePageId: PAGE_ID,
        sourceFormId: FORM_ID,
      });
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("com formulário mapeado e ativo: usa funil/origem/tags do mapeamento, sem consultar os padrões", async () => {
      mockGetDocument.mockResolvedValueOnce({
        secretRef: SECRET_REF,
        pages: [
          {
            pageId: PAGE_ID,
            forms: [
              {
                formId: FORM_ID,
                active: true,
                funnelId: "funnel-mapeado",
                originId: "origin-mapeado",
                tagIds: ["tag-vip"],
              },
            ],
          },
        ],
      });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetDefaultFunnelId).not.toHaveBeenCalled();
      expect(mockGetDefaultOriginId).not.toHaveBeenCalled();
      expect(mockGetFirstColumnId).toHaveBeenCalledWith(COMPANY_ID, "funnel-mapeado");
      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({
          funnelId: "funnel-mapeado",
          originId: "origin-mapeado",
          tagIds: ["tag-vip"],
        }),
      );
    });

    it("ignora mapeamento de formulário inativo e cai nos padrões da empresa", async () => {
      mockGetDocument.mockResolvedValueOnce({
        secretRef: SECRET_REF,
        pages: [
          {
            pageId: PAGE_ID,
            forms: [
              {
                formId: FORM_ID,
                active: false,
                funnelId: "funnel-mapeado",
                originId: "origin-mapeado",
                tagIds: ["tag-vip"],
              },
            ],
          },
        ],
      });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockGetDefaultFunnelId).toHaveBeenCalledWith(COMPANY_ID);
      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({ funnelId: "funnel-default", tagIds: [] }),
      );
    });

    it("monta o nome a partir de first_name/last_name quando full_name não vem", async () => {
      mockGetLeadData.mockResolvedValueOnce({
        id: LEADGEN_ID,
        fieldData: [
          { name: "first_name", values: ["João"] },
          { name: "last_name", values: ["Pereira"] },
          { name: "phone_number", values: ["+5511988887777"] },
        ],
      });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({
          name: "João Pereira",
          phone: "+5511988887777",
          email: undefined,
        }),
      );
    });

    it("usa 'Lead do Facebook' quando nenhum campo de nome vem preenchido", async () => {
      mockGetLeadData.mockResolvedValueOnce({
        id: LEADGEN_ID,
        fieldData: [{ name: "phone_number", values: ["+5511988887777"] }],
      });
      const res = buildRes();

      await facebookLeadWebhookHandler(buildPostRequest(buildLeadgenPayload()), res);

      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({ name: "Lead do Facebook" }),
      );
    });

    it("processa múltiplos entries/changes do mesmo payload", async () => {
      const res = buildRes();
      const payload = {
        object: "page",
        entry: [
          {
            id: "entry-1",
            time: 1700000000,
            changes: [
              {
                field: "leadgen",
                value: {
                  leadgen_id: "lead-1",
                  page_id: PAGE_ID,
                  form_id: FORM_ID,
                  created_time: 1700000000,
                },
              },
            ],
          },
          {
            id: "entry-2",
            time: 1700000001,
            changes: [
              {
                field: "leadgen",
                value: {
                  leadgen_id: "lead-2",
                  page_id: PAGE_ID,
                  form_id: FORM_ID,
                  created_time: 1700000001,
                },
              },
            ],
          },
        ],
      };

      await facebookLeadWebhookHandler(buildPostRequest(payload), res);

      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({ externalLeadId: "lead-1" }),
      );
      expect(mockCreate).toHaveBeenCalledWith(
        COMPANY_ID,
        expect.objectContaining({ externalLeadId: "lead-2" }),
      );
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });

    it("responde 200 sem processar nada quando object não é 'page'", async () => {
      const res = buildRes();

      await facebookLeadWebhookHandler(
        buildPostRequest({ object: "instagram", entry: [] }),
        res,
      );

      expect(mockExistsByExternalId).not.toHaveBeenCalled();
      expect(res.sendStatus).toHaveBeenCalledWith(200);
    });
  });

  it("responde 405 pra métodos que não são GET nem POST", async () => {
    const res = buildRes();

    await facebookLeadWebhookHandler(
      { method: "PUT" } as unknown as Request,
      res,
    );

    expect(res.sendStatus).toHaveBeenCalledWith(405);
  });
});
