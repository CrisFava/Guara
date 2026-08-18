import { onRequest } from "firebase-functions/https";
import { logger } from "firebase-functions";

import type { HttpsOptions, HttpsFunction } from "firebase-functions/https";

// `onRequest` só expõe o tipo do handler (request, response) através da sua
// própria assinatura — não há um tipo exportado pra `express.Response` aqui,
// então extraímos o tipo do handler direto da última overload de `onRequest`
// em vez de depender de `express` como dependência própria.
type Handler = Parameters<typeof onRequest>[0];

/**
 * Equivalente a `onCallHandler`, mas pra endpoints HTTP crus (`onRequest`) —
 * usado por webhooks de integrações externas que chamam sem autenticação
 * Firebase (ex.: `functions-meta-integration`). Não dá pra "lançar" um erro
 * pro chamador como no callable: em erro não tratado, loga com contexto e
 * responde 500 (sem sobrescrever uma resposta que o handler já tenha enviado).
 */
export function onRequestHandler(
  handler: Handler,
  options: HttpsOptions = {},
): HttpsFunction {
  return onRequest(
    {
      invoker: "public",
      region: "southamerica-east1",
      concurrency: 80,
      cpu: 1,
      ...options,
    },
    async (req, res) => {
      try {
        await handler(req, res);
      } catch (err) {
        logger.error("Unhandled error in HTTP function", err, {
          function: process.env.FUNCTION_TARGET ?? process.env.K_SERVICE ?? null,
          method: req.method,
          path: req.path,
        });
        if (!res.headersSent) {
          res.sendStatus(500);
        }
      }
    },
  );
}
