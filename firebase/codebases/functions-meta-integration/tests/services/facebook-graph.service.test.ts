import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FacebookGraphService } from "../../src/services/facebook-graph.service";

const SHORT_LIVED_TOKEN =
  "EAAG7ZBZC9ZBZBQoBAK8ZC7ZBZBqZBoZBZCZAZBqZBoZBZCZAZBqZBoZBZCZAZBq";
const LONG_LIVED_TOKEN =
  "EAAG7ZBZC9ZBZBQoBALongLivedTokenZAqZBoZBZCZAZBqZBoZBZCZAZBqZBoZBZCZAZBq";

describe("FacebookGraphService", () => {
  const originalFetch = global.fetch;
  const originalAppId = process.env.FACEBOOK_APP_ID;
  const originalAppSecret = process.env.FACEBOOK_APP_SECRET;

  beforeEach(() => {
    process.env.FACEBOOK_APP_ID = "1234567890123456";
    process.env.FACEBOOK_APP_SECRET = "b3f1c2a9d8e7f6a5b4c3d2e1f0a9b8c7";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.FACEBOOK_APP_ID = originalAppId;
    process.env.FACEBOOK_APP_SECRET = originalAppSecret;
    vi.restoreAllMocks();
  });

  describe("exchangeCodeForSystemUserToken", () => {
    it("troca o code pelo token de sistema usando client_id/client_secret do ambiente", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          access_token: LONG_LIVED_TOKEN,
          token_type: "bearer",
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const token =
        await FacebookGraphService.exchangeCodeForSystemUserToken(
          "AUTH-CODE-abc123",
        );

      expect(token).toBe(LONG_LIVED_TOKEN);
      const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
      expect(calledUrl.pathname).toBe("/v23.0/oauth/access_token");
      expect(calledUrl.searchParams.has("grant_type")).toBe(false);
      expect(calledUrl.searchParams.get("client_id")).toBe(
        "1234567890123456",
      );
      expect(calledUrl.searchParams.get("client_secret")).toBe(
        "b3f1c2a9d8e7f6a5b4c3d2e1f0a9b8c7",
      );
      expect(calledUrl.searchParams.get("code")).toBe("AUTH-CODE-abc123");
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () =>
          JSON.stringify({
            error: {
              message: "Invalid verification code format.",
              type: "OAuthException",
              code: 100,
            },
          }),
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.exchangeCodeForSystemUserToken("AUTH-CODE-abc123"),
      ).rejects.toThrow(/Graph API \/oauth\/access_token falhou \(400\)/);
    });
  });

  describe("getBusinessInfo", () => {
    it("busca client_business_id em /me e depois o nome do Business", async () => {
      const fetchMock = vi.fn();
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "app-scoped-id-123",
          client_business_id: "998877665544332",
        }),
      });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "998877665544332",
          name: "Imobiliária Vista Alegre Ltda",
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const info = await FacebookGraphService.getBusinessInfo(LONG_LIVED_TOKEN);

      expect(info).toEqual({
        businessId: "998877665544332",
        businessName: "Imobiliária Vista Alegre Ltda",
      });

      const firstUrl = new URL(fetchMock.mock.calls[0][0] as string);
      expect(firstUrl.pathname).toBe("/v23.0/me");
      expect(firstUrl.searchParams.get("fields")).toBe("client_business_id");

      const secondUrl = new URL(fetchMock.mock.calls[1][0] as string);
      expect(secondUrl.pathname).toBe("/v23.0/998877665544332");
      expect(secondUrl.searchParams.get("fields")).toBe("name");
    });
  });

  describe("listPages", () => {
    it("devolve a lista de páginas administradas pelo usuário, com o access_token de cada uma", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "102934857612345",
              name: "Imobiliária Vista Alegre",
              access_token: "PAGE-TOKEN-102934857612345",
            },
            {
              id: "108273645910238",
              name: "Vista Alegre Empreendimentos",
              access_token: "PAGE-TOKEN-108273645910238",
            },
          ],
          paging: { cursors: { before: "abc", after: "def" } },
        }),
      }) as unknown as typeof fetch;

      const pages = await FacebookGraphService.listPages(LONG_LIVED_TOKEN);

      expect(pages).toEqual([
        {
          id: "102934857612345",
          name: "Imobiliária Vista Alegre",
          access_token: "PAGE-TOKEN-102934857612345",
        },
        {
          id: "108273645910238",
          name: "Vista Alegre Empreendimentos",
          access_token: "PAGE-TOKEN-108273645910238",
        },
      ]);
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => "Invalid OAuth access token.",
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.listPages(LONG_LIVED_TOKEN),
      ).rejects.toThrow(/Graph API \/me\/accounts falhou \(401\)/);
    });

    it("segue paging.next e junta os itens de todas as páginas", async () => {
      const fetchMock = vi.fn();
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "102934857612345",
              name: "Imobiliária Vista Alegre",
              access_token: "PAGE-TOKEN-102934857612345",
            },
          ],
          paging: { next: "https://graph.facebook.com/v23.0/me/accounts?after=abc" },
        }),
      });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "108273645910238",
              name: "Vista Alegre Empreendimentos",
              access_token: "PAGE-TOKEN-108273645910238",
            },
          ],
          paging: {},
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const pages = await FacebookGraphService.listPages(LONG_LIVED_TOKEN);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(pages.map((p) => p.id)).toEqual([
        "102934857612345",
        "108273645910238",
      ]);
    });
  });

  describe("listAdAccounts", () => {
    it("devolve as contas de anúncio com balance e status crus da Graph API", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "act_1234567890",
              name: "Vista Alegre Ads",
              currency: "BRL",
              balance: "150050",
              account_status: 1,
            },
          ],
          paging: {},
        }),
      }) as unknown as typeof fetch;

      const accounts = await FacebookGraphService.listAdAccounts(LONG_LIVED_TOKEN);

      expect(accounts).toEqual([
        {
          id: "act_1234567890",
          name: "Vista Alegre Ads",
          currency: "BRL",
          balance: "150050",
          account_status: 1,
        },
      ]);
    });

    it("segue paging.next quando há mais de uma página de contas", async () => {
      const fetchMock = vi.fn();
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "act_1234567890",
              name: "Conta 1",
              currency: "BRL",
              balance: "0",
              account_status: 1,
            },
          ],
          paging: { next: "https://graph.facebook.com/v23.0/me/adaccounts?after=abc" },
        }),
      });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "act_0987654321",
              name: "Conta 2",
              currency: "BRL",
              balance: "0",
              account_status: 1,
            },
          ],
          paging: {},
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const accounts = await FacebookGraphService.listAdAccounts(LONG_LIVED_TOKEN);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(accounts.map((a) => a.id)).toEqual(["act_1234567890", "act_0987654321"]);
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: async () => "Missing ads_read permission.",
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.listAdAccounts(LONG_LIVED_TOKEN),
      ).rejects.toThrow(/Graph API \/me\/adaccounts falhou \(403\)/);
    });
  });

  describe("getAdAccountSummary", () => {
    it("converte balance/amount_spent/spend_cap de centavos pra unidade cheia", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          balance: "150000",
          amount_spent: "980000",
          currency: "BRL",
          spend_cap: "500000",
        }),
      }) as unknown as typeof fetch;

      const summary = await FacebookGraphService.getAdAccountSummary(
        "act_123456789",
        LONG_LIVED_TOKEN,
      );

      expect(summary).toEqual({
        balance: 1500,
        amountSpent: 9800,
        currency: "BRL",
        spendCap: 5000,
      });
    });

    it("devolve null quando a Graph API não manda o campo", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ currency: "BRL" }),
      }) as unknown as typeof fetch;

      const summary = await FacebookGraphService.getAdAccountSummary(
        "act_123456789",
        LONG_LIVED_TOKEN,
      );

      expect(summary).toEqual({
        balance: null,
        amountSpent: null,
        currency: "BRL",
        spendCap: null,
      });
    });
  });

  describe("listCampaigns", () => {
    it("filtra campanhas DELETED/ARCHIVED direto na Graph API", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "23851",
              name: "Campanha Lançamento",
              status: "ACTIVE",
              effective_status: "ACTIVE",
              objective: "OUTCOME_LEADS",
            },
          ],
          paging: {},
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const campaigns = await FacebookGraphService.listCampaigns(
        "act_123456789",
        LONG_LIVED_TOKEN,
      );

      expect(campaigns).toHaveLength(1);
      const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
      const filtering = JSON.parse(calledUrl.searchParams.get("filtering") ?? "[]");
      expect(filtering).toEqual([
        { field: "effective_status", operator: "NOT_IN", value: ["DELETED", "ARCHIVED"] },
      ]);
    });
  });

  describe("getDailyInsights", () => {
    it("chama /insights com level=campaign e time_range/time_increment corretos", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            {
              campaign_id: "23851",
              campaign_name: "Campanha Lançamento",
              spend: "123.45",
              actions: [{ action_type: "lead", value: "3" }],
              date_start: "2026-08-01",
            },
          ],
          paging: {},
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const rows = await FacebookGraphService.getDailyInsights(
        "act_123456789",
        LONG_LIVED_TOKEN,
        "2026-08-01",
        "2026-08-19",
      );

      expect(rows).toHaveLength(1);
      const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
      expect(calledUrl.searchParams.get("level")).toBe("campaign");
      expect(calledUrl.searchParams.get("time_increment")).toBe("1");
      expect(JSON.parse(calledUrl.searchParams.get("time_range") ?? "{}")).toEqual({
        since: "2026-08-01",
        until: "2026-08-19",
      });
    });
  });

  describe("subscribePageToLeadgen", () => {
    it("inscreve a página no campo leadgen usando o token DELA", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      await FacebookGraphService.subscribePageToLeadgen(
        "102934857612345",
        "PAGE-TOKEN-102934857612345",
      );

      const [calledUrl, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
      expect(calledUrl.pathname).toBe("/v23.0/102934857612345/subscribed_apps");
      expect(calledUrl.searchParams.get("subscribed_fields")).toBe("leadgen");
      expect(calledUrl.searchParams.get("access_token")).toBe(
        "PAGE-TOKEN-102934857612345",
      );
      expect(init.method).toBe("POST");
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "Invalid parameter",
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.subscribePageToLeadgen(
          "102934857612345",
          "PAGE-TOKEN-102934857612345",
        ),
      ).rejects.toThrow(/Graph API \/102934857612345\/subscribed_apps falhou \(400\)/);
    });
  });

  describe("unsubscribePageFromLeadgen", () => {
    it("remove a inscrição da página com o token dela", async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true });
      global.fetch = fetchMock as unknown as typeof fetch;

      await FacebookGraphService.unsubscribePageFromLeadgen(
        "102934857612345",
        "PAGE-TOKEN-102934857612345",
      );

      const [calledUrl, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
      expect(calledUrl.pathname).toBe("/v23.0/102934857612345/subscribed_apps");
      expect(calledUrl.searchParams.get("access_token")).toBe(
        "PAGE-TOKEN-102934857612345",
      );
      expect(init.method).toBe("DELETE");
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "Invalid parameter",
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.unsubscribePageFromLeadgen(
          "102934857612345",
          "PAGE-TOKEN-102934857612345",
        ),
      ).rejects.toThrow(/Graph API \/102934857612345\/subscribed_apps falhou \(400\)/);
    });
  });

  describe("getLeadData", () => {
    it("devolve o field_data do lead usando o token da página", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: "9182736450192837",
          field_data: [
            { name: "full_name", values: ["João da Silva"] },
            { name: "phone_number", values: ["+5511999998888"] },
          ],
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const lead = await FacebookGraphService.getLeadData(
        "9182736450192837",
        "PAGE-TOKEN-102934857612345",
      );

      expect(lead).toEqual({
        id: "9182736450192837",
        fieldData: [
          { name: "full_name", values: ["João da Silva"] },
          { name: "phone_number", values: ["+5511999998888"] },
        ],
      });
      const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
      expect(calledUrl.pathname).toBe("/v23.0/9182736450192837");
      expect(calledUrl.searchParams.get("fields")).toBe("field_data");
      expect(calledUrl.searchParams.get("access_token")).toBe(
        "PAGE-TOKEN-102934857612345",
      );
    });

    it("lança erro quando a Graph API responde com falha", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "Unsupported get request.",
      }) as unknown as typeof fetch;

      await expect(
        FacebookGraphService.getLeadData(
          "9182736450192837",
          "PAGE-TOKEN-102934857612345",
        ),
      ).rejects.toThrow(/Graph API \/9182736450192837 falhou \(400\)/);
    });
  });
});
