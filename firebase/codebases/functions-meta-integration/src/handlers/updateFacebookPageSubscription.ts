import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import { onCallHandler, requireCompanyAccess } from "functions-shared";
import { FacebookGraphService } from "../services/facebook-graph.service";
import { MetaSecretRepository } from "../repositories/meta-secret.repository";
import { FacebookAdsIntegrationRepository } from "../repositories/facebook-ads-integration.repository";
import type { FacebookAdsIntegrationDTO } from "../types/facebook-ads-integration.dto";

const schema = z.object({
  companyId: z.string().min(1),
  pageId: z.string().min(1),
  subscribed: z.boolean(),
});

/**
 * Liga/desliga a inscrição de uma página específica no webhook de leadgen do
 * App, sem afetar as outras páginas conectadas da empresa.
 * Auth: requireCompanyAccess(req, data.companyId, "às integrações da empresa").
 */
export const updateFacebookPageSubscriptionHandler = onCallHandler(
  async (req) => {
    const { success, data, error } = schema.safeParse(req.data);
    if (!success) {
      throw new HttpsError(
        "invalid-argument",
        error.issues.map((i) => i.message).join(", "),
      );
    }

    const { companyId } = requireCompanyAccess(
      req,
      data.companyId,
      "às integrações da empresa",
    );

    const integration =
      await FacebookAdsIntegrationRepository.getDocument(companyId);
    if (!integration) {
      throw new HttpsError(
        "failed-precondition",
        "Empresa sem integração com o Facebook Ads.",
      );
    }

    const page = integration.pages.find((p) => p.pageId === data.pageId);
    if (!page) {
      throw new HttpsError(
        "not-found",
        "Página não encontrada nesta integração.",
      );
    }

    const { pageTokens } = await MetaSecretRepository.getTokens(
      integration.secretRef,
    );
    const pageToken = pageTokens[data.pageId];
    if (!pageToken) {
      throw new HttpsError(
        "failed-precondition",
        "Token dessa página não encontrado. Reconecte a conta do Facebook Ads.",
      );
    }

    try {
      if (data.subscribed) {
        await FacebookGraphService.subscribePageToLeadgen(
          data.pageId,
          pageToken,
        );
      } else {
        await FacebookGraphService.unsubscribePageFromLeadgen(
          data.pageId,
          pageToken,
        );
      }
    } catch (err) {
      logger.error("updateFacebookPageSubscription: falha na Graph API", err, {
        companyId,
        pageId: data.pageId,
      });
      throw new HttpsError(
        "failed-precondition",
        "Não foi possível atualizar a inscrição dessa página no Facebook.",
      );
    }

    const result: FacebookAdsIntegrationDTO =
      await FacebookAdsIntegrationRepository.updatePageSubscription(
        companyId,
        data.pageId,
        data.subscribed,
      );

    logger.info("updateFacebookPageSubscription", {
      companyId,
      pageId: data.pageId,
      subscribed: data.subscribed,
    });

    return result;
  },
);
