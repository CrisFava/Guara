import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import { onCallHandler, requireCompanyAccess } from "functions-shared";
import type { FacebookAdAccountIntegration } from "functions-shared";
import { FacebookGraphService } from "../services/facebook-graph.service";
import { FacebookAdsSyncService } from "../services/facebook-ads-sync.service";
import { MetaSecretRepository } from "../repositories/meta-secret.repository";
import { FacebookAdsIntegrationRepository } from "../repositories/facebook-ads-integration.repository";
import type { FacebookAdsIntegrationDTO } from "../types/facebook-ads-integration.dto";

/** Backfill inicial ao conectar/selecionar conta de anúncios — o sync periódico só refaz uma janela de 30 dias. */
const INITIAL_BACKFILL_WINDOW_DAYS = 90;

const schema = z.object({
  companyId: z.string().min(1),
  code: z.string().min(1),
});

/**
 * Recebe o authorization `code` que o FB.login() devolveu no frontend
 * (Facebook Login for Business, `config_id` + `response_type: "code"`,
 * configuration de Business Integration System User), troca por um token de
 * sistema (não expira por padrão — diferente do token de usuário de curta
 * duração do fluxo antigo), lê o Business + páginas + contas de anúncio que
 * foram concedidas no seletor nativo da Meta, guarda o token no Secret
 * Manager e salva o documento de integração da empresa. Páginas não têm
 * seleção própria — vêm prontas do popup do Facebook. Contas de anúncio já
 * vêm prontas também, mas com mais de uma o dashboard de marketing pede pra
 * empresa escolher qual alimenta os dados (ver selectFacebookAdAccount);
 * com exatamente uma, ela já sai auto-selecionada e o backfill inicial roda
 * aqui mesmo.
 * Auth: requireCompanyAccess(req, data.companyId, "às integrações da empresa").
 */
export const connectFacebookAdsHandler = onCallHandler(async (req) => {
  const { success, data, error } = schema.safeParse(req.data);
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  const { uid, companyId } = requireCompanyAccess(
    req,
    data.companyId,
    "às integrações da empresa",
  );

  let systemUserToken: string;
  let business: { businessId: string; businessName: string };
  let pages: { id: string; name: string; access_token: string }[];
  try {
    systemUserToken = await FacebookGraphService.exchangeCodeForSystemUserToken(
      data.code,
    );
    [business, pages] = await Promise.all([
      FacebookGraphService.getBusinessInfo(systemUserToken),
      FacebookGraphService.listPages(systemUserToken),
    ]);
  } catch (err) {
    logger.error("connectFacebookAds: falha na Graph API", err, { companyId });
    throw new HttpsError(
      "failed-precondition",
      "Não foi possível conectar com o Facebook. Tente novamente.",
    );
  }

  // Requer o escopo ads_read, que pode não ter sido concedido (ex: usuário
  // logando de novo antes de o app pedir o escopo, ou negou na hora). Isolado
  // do Promise.all acima pra nunca derrubar a conexão base de Páginas/Leads.
  let rawAdAccounts: Awaited<ReturnType<typeof FacebookGraphService.listAdAccounts>> = [];
  let adAccountsFetchFailed = false;
  try {
    rawAdAccounts = await FacebookGraphService.listAdAccounts(systemUserToken);
  } catch (err) {
    adAccountsFetchFailed = true;
    logger.warn("connectFacebookAds: não foi possível listar contas de anúncios", err, {
      companyId,
    });
  }

  // Inscreve cada página no webhook de leadgen com o token DELA. Best-effort:
  // uma falha isolada não derruba a conexão, só deixa `subscribed: false`
  // pra essa página (fica sem receber leads automaticamente até reconectar).
  const pageTokens: Record<string, string> = {};
  const pagesWithSubscription = await Promise.all(
    pages.map(async (p) => {
      pageTokens[p.id] = p.access_token;
      let subscribed = false;
      try {
        await FacebookGraphService.subscribePageToLeadgen(
          p.id,
          p.access_token,
        );
        subscribed = true;
      } catch (err) {
        logger.error(
          "connectFacebookAds: falha ao inscrever página no webhook de leads",
          err,
          { companyId, pageId: p.id },
        );
      }
      return { pageId: p.id, pageName: p.name, subscribed, forms: [] };
    }),
  );

  const adAccounts: FacebookAdAccountIntegration[] = rawAdAccounts.map((a) => ({
    adAccountId: a.id,
    name: a.name,
    currency: a.currency,
    balance: Number(a.balance) / 100,
    accountStatus: a.account_status,
  }));
  const selectedAdAccountId =
    adAccounts.length === 1 ? adAccounts[0].adAccountId : null;

  const secretRef = await MetaSecretRepository.saveTokens(companyId, {
    userToken: systemUserToken,
    pageTokens,
  });

  logger.info("connectFacebookAds", {
    companyId,
    fbUserId: business.businessId,
    pages: pages.length,
    adAccounts: adAccounts.length,
    adAccountsFetchFailed,
  });

  const result: FacebookAdsIntegrationDTO =
    await FacebookAdsIntegrationRepository.save(companyId, uid, {
      fbUserId: business.businessId,
      fbUserName: business.businessName,
      secretRef,
      pages: pagesWithSubscription,
      adAccounts,
      selectedAdAccountId,
      adAccountsFetchFailed,
    });

  if (selectedAdAccountId) {
    await FacebookAdsSyncService.syncCompany(companyId, INITIAL_BACKFILL_WINDOW_DAYS);
  }

  return result;
});
