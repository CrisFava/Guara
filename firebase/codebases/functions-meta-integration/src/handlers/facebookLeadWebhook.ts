import { logger } from "firebase-functions";
import type { Request } from "firebase-functions/https";
import type { Response } from "express";

import { database, onRequestHandler } from "functions-shared";
import type {
  FacebookPageLinkDocument,
  FacebookLeadFormMapping,
} from "functions-shared";
import {
  FacebookGraphService,
  type FacebookLeadFieldData,
} from "../services/facebook-graph.service";
import { MetaSecretRepository } from "../repositories/meta-secret.repository";
import { FacebookAdsIntegrationRepository } from "../repositories/facebook-ads-integration.repository";
import { CrmDefaultsRepository } from "../repositories/crm-defaults.repository";
import { LeadIngestRepository } from "../repositories/lead-ingest.repository";
import { verifyFacebookSignature } from "../utils/verifyFacebookSignature.util";
import type {
  FacebookLeadgenChangeValue,
  FacebookWebhookPayload,
} from "../types/facebook-webhook.dto";

function mapFieldData(fieldData: FacebookLeadFieldData[]): {
  name: string;
  phone: string;
  email?: string;
} {
  const fields: Record<string, string> = {};
  for (const f of fieldData) {
    fields[f.name] = f.values[0] ?? "";
  }

  const name =
    fields.full_name ||
    [fields.first_name, fields.last_name].filter(Boolean).join(" ") ||
    "Lead do Facebook";

  return {
    name,
    phone: fields.phone_number ?? "",
    email: fields.email || undefined,
  };
}

function findFormMapping(
  pages: { pageId: string; forms: FacebookLeadFormMapping[] }[],
  pageId: string,
  formId: string,
): FacebookLeadFormMapping | undefined {
  const page = pages.find((p) => p.pageId === pageId);
  return page?.forms.find((f) => f.formId === formId && f.active);
}

/**
 * Processa um evento `leadgen` do webhook: resolve a empresa dona da
 * página, busca os dados do lead na Graph API e cria o Lead no CRM. Sem
 * mapeamento de formulário (`pages[].forms` ainda vazio — tela de
 * mapeamento não existe), cai no funil/origem padrão da empresa.
 */
async function processLeadgenEvent(
  value: FacebookLeadgenChangeValue,
): Promise<void> {
  const { leadgen_id: leadgenId, page_id: pageId, form_id: formId } = value;

  const linkSnap = await database
    .collection("facebook_page_links")
    .doc(pageId)
    .get();
  if (!linkSnap.exists) {
    logger.warn("facebookLeadWebhook: página sem vínculo de empresa", {
      pageId,
    });
    return;
  }
  const { companyId } = linkSnap.data() as FacebookPageLinkDocument;

  if (await LeadIngestRepository.existsByExternalId(companyId, leadgenId)) {
    logger.info("facebookLeadWebhook: lead já importado, ignorando reenvio", {
      companyId,
      leadgenId,
    });
    return;
  }

  const integration =
    await FacebookAdsIntegrationRepository.getDocument(companyId);
  if (!integration) {
    logger.error("facebookLeadWebhook: empresa sem integração ativa", {
      companyId,
      pageId,
    });
    return;
  }

  const { pageTokens } = await MetaSecretRepository.getTokens(
    integration.secretRef,
  );
  const pageToken = pageTokens[pageId];
  if (!pageToken) {
    logger.error("facebookLeadWebhook: sem token guardado pra essa página", {
      companyId,
      pageId,
    });
    return;
  }

  const leadData = await FacebookGraphService.getLeadData(leadgenId, pageToken);
  const { name, phone, email } = mapFieldData(leadData.fieldData);

  const mapping = findFormMapping(integration.pages, pageId, formId);
  const funnelId =
    mapping?.funnelId ??
    (await CrmDefaultsRepository.getDefaultFunnelId(companyId));
  const originId =
    mapping?.originId ??
    (await CrmDefaultsRepository.getDefaultOriginId(companyId));
  const tagIds = mapping?.tagIds ?? [];
  const status = await CrmDefaultsRepository.getFirstColumnId(
    companyId,
    funnelId,
  );

  const leadId = await LeadIngestRepository.create(companyId, {
    funnelId,
    status,
    originId,
    tagIds,
    name,
    phone,
    email,
    externalLeadId: leadgenId,
    sourcePageId: pageId,
    sourceFormId: formId,
  });

  logger.info("facebookLeadWebhook: lead criado", {
    companyId,
    leadId,
    pageId,
    formId,
  });
}

/**
 * Handshake de verificação que a Meta faz (GET) ao salvar a Callback URL no
 * App Dashboard: confere `hub.verify_token` contra FACEBOOK_WEBHOOK_VERIFY_TOKEN
 * e ecoa `hub.challenge` de volta.
 */
function handleVerification(req: Request, res: Response): void {
  const mode = req.query["hub.mode"] as string | undefined;
  const token = req.query["hub.verify_token"] as string | undefined;
  const challenge = req.query["hub.challenge"] as string | undefined;

  const isValid =
    mode === "subscribe" && token === process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN;

  if (isValid) {
    res.status(200).send(challenge ?? "");
  } else {
    res.sendStatus(403);
  }
}

/**
 * Notificação (POST) de um novo lead. Autentica pelo header
 * `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru com FACEBOOK_APP_SECRET,
 * já que não há sessão/usuário Firebase aqui) e processa cada evento
 * `leadgen` do payload.
 */
async function handleLeadNotification(req: Request, res: Response): Promise<void> {
  const signature = req.headers["x-hub-signature-256"];
  const validSignature = verifyFacebookSignature(
    req.rawBody,
    typeof signature === "string" ? signature : undefined,
    process.env.FACEBOOK_APP_SECRET ?? "",
  );
  if (!validSignature) {
    logger.error("facebookLeadWebhook: assinatura inválida");
    res.sendStatus(403);
    return;
  }

  const body = req.body as FacebookWebhookPayload;
  if (body.object === "page") {
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== "leadgen") continue;
        await processLeadgenEvent(change.value);
      }
    }
  }

  res.sendStatus(200);
}

/**
 * Endpoint HTTP (não callable — a Meta chama sem autenticação Firebase) que
 * recebe o webhook de Lead Ads. Erros não tratados por `handleLeadNotification`
 * viram 500 automaticamente via `onRequestHandler`, o que faz a Meta reentregar
 * a notificação depois — seguro porque `processLeadgenEvent` já é idempotente
 * (dedupe por `externalLeadId`).
 */
export const facebookLeadWebhookHandler = onRequestHandler(async (req, res) => {
  switch (req.method) {
    case "GET":
      handleVerification(req, res);
      return;
    case "POST":
      await handleLeadNotification(req, res);
      return;
    default:
      res.sendStatus(405);
  }
});
