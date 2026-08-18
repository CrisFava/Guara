# Configuração do webhook de Lead Ads do Facebook

Runbook de infraestrutura: como cadastrar o webhook de Lead Ads da Meta pra este projeto. É um
passo **único por ambiente** (dev/staging/prod) — não se repete por cliente/empresa e não se repete
por campanha. Feito manualmente hoje; a seção "Automatizando" no fim explica como isso poderia virar
um script.

## Conceito

- Existe **uma única URL de webhook pra todo o sistema** — não uma por empresa, nem por campanha.
- A Meta não sabe (nem precisa saber) quem é o cliente. O evento `leadgen` que ela envia carrega só
  `page_id`, `form_id` e `leadgen_id`. Quem resolve "isso é da empresa X" somos nós, via o documento
  `facebook_page_links/{pageId} → companyId`, criado automaticamente quando uma empresa conecta a
  conta do Facebook Ads pelo portal (`connectFacebookAdsHandler`, que já inscreve cada página dela
  no webhook do App).
- Ou seja: **este runbook só precisa rodar uma vez por ambiente**. Depois disso, toda empresa nova
  que conectar a conta e toda campanha nova que ela criar em cima de uma página já conectada
  funcionam sem nenhum passo manual adicional.

## Pré-requisitos

1. Um App criado em [developers.facebook.com](https://developers.facebook.com), com os produtos
   **Webhooks** e **Facebook Login for Business** adicionados.
2. `FACEBOOK_APP_ID` e `FACEBOOK_APP_SECRET` desse App preenchidos no `firebase/.env` real (hoje só
   existem como chave vazia em [`firebase/.env.example`](firebase/.env.example)).
3. `FACEBOOK_WEBHOOK_VERIFY_TOKEN` — **não vem da Meta**, é uma string secreta escolhida por nós
   (ex: um UUID gerado agora) e colocada no mesmo `firebase/.env`. Serve só pra Meta provar, no
   handshake de verificação, que está falando com o App certo.
4. `VITE_FACEBOOK_APP_ID` no `.env` do `frontend/app` — só o App ID, é público, usado pelo SDK JS no
   botão "Conectar Facebook Ads" do portal.

## Passo 1 — Deploy

A Meta só aceita cadastrar um Callback URL que já responda ao handshake `GET` na hora do cadastro.
Então a function precisa estar deployada antes do Passo 2:

```bash
cd firebase
npm run deploy
```

Depois, pegar a URL real da function no **Firebase Console → Functions → `facebookLeadWebhookHandler`
→ aba "Trigger"**. É 2ª geração (Cloud Run por baixo), então essa URL só existe depois do primeiro
deploy — não dá pra prever com antecedência.

## Passo 2 — Cadastrar no App Dashboard

No App, em **Webhooks → objeto `page` → "Edit Subscription"**:

- **Callback URL**: a URL do Passo 1
- **Verify Token**: o mesmo valor de `FACEBOOK_WEBHOOK_VERIFY_TOKEN`
- Clicar **"Verify and Save"** — a Meta faz o `GET` na hora (ver `handleVerification` em
  [`facebookLeadWebhook.ts`](firebase/codebases/functions-meta-integration/src/handlers/facebookLeadWebhook.ts)).
  Se o token bater, aprova.
- Marcar o campo **`leadgen`** como inscrito nesse objeto.

## Passo 3 — App Review (obrigatório pra clientes reais)

`leads_retrieval` e `pages_show_list` — usados no login do frontend
([`facebook-sdk.util.ts`](frontend/app/src/utils/facebook-sdk.util.ts)) — exigem **Advanced Access**
via App Review da Meta pra funcionar com contas que não sejam Admin/Developer/Tester do App. Sem
isso, só a própria equipe consegue testar o fluxo de "Conectar Facebook Ads" — nenhum cliente real
consegue conectar a conta dele. A revisão da Meta não é instantânea, vale submeter com antecedência.

## Depois de configurado

Nenhum passo manual adicional é necessário por empresa ou por campanha. O fluxo dentro do produto já
cuida do resto: empresa clica "Conectar Facebook Ads" → autentica via popup → o backend
(`connectFacebookAdsHandler`) lista as páginas dela, inscreve cada uma no webhook do App e grava o
vínculo `facebook_page_links/{pageId} → companyId`. A partir daí, toda campanha nova daquela página
já cai automaticamente no CRM da empresa certa.

## Automatizando

O Passo 2 pode ser feito via API em vez do Dashboard: `POST /{app-id}/subscriptions` da Graph API
faz o mesmo cadastro (`callback_url`, `fields=leadgen`, `verify_token`), usando um **App Access
Token** (`{FACEBOOK_APP_ID}|{FACEBOOK_APP_SECRET}` — não precisa de token de usuário). Não foi
automatizado ainda porque é uma ação rara (uma vez por ambiente, ou quando a URL da function muda) —
um script avulso ou um passo pós-deploy resolveria, mas não compensa uma tela de portal pra isso.
