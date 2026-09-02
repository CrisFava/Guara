// Preenche o campo `searchTokens` (prefixos por palavra dos campos
// buscáveis, usado pela busca livre via `array-contains`) nos documentos já
// existentes das coleções abaixo — o campo só passou a ser gravado pelo
// código novo, então documentos antigos ficam mudos pra busca até essa
// migração rodar:
//
//   admins/{uid}                              <- name, email
//   companies/{id}                            <- displayName, legalInformation.tradeName, contact.email
//   companies/{id}/real_estates/{id}          <- code
//   library/hub/guides/{id}                   <- name, intentTags, platformTags
//   plans/{id}                                <- name
//   finance_transactions/{id}                 <- companyName, subcategoryName, description
//
// Idempotente: recalcula sempre, mas só grava quando o resultado muda.
//
// Por padrão roda em modo --dry-run (só mostra o que mudaria). Passe --apply
// para gravar de verdade. Use --only=<coleção> pra rodar uma de cada vez
// (nome igual ao da primeira coluna acima, ex.: --only=admins).
//
// Uso:
//   node scripts/migrate-backfill-search-tokens.js [--apply] [--only=<coleção>]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const BATCH_LIMIT = 450;
const MAX_PREFIX_LENGTH = 20;

const serviceAccount = require(path.resolve(__dirname, 'serviceAccount.json'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

/** Espelha buildSearchTokens de functions-shared/src/utils/search.util.ts. */
function buildSearchTokens(...fields) {
  const tokens = new Set();

  for (const field of fields) {
    const values = Array.isArray(field) ? field : [field];
    for (const value of values) {
      if (!value) continue;

      const words = value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      for (const word of words) {
        for (let i = 1; i <= Math.min(word.length, MAX_PREFIX_LENGTH); i++) {
          tokens.add(word.slice(0, i));
        }
      }
    }
  }

  return [...tokens];
}

function tokensEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((token, i) => token === sortedB[i]);
}

async function commitInChunks(writes) {
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + BATCH_LIMIT)) {
      batch.update(write.ref, { searchTokens: write.searchTokens });
    }
    await batch.commit();
  }
}

async function backfillCollection(snap, label, computeTokens) {
  const writes = [];

  for (const doc of snap.docs) {
    const data = doc.data();
    const tokens = computeTokens(data);
    if (tokensEqual(data.searchTokens, tokens)) continue;

    console.log(`[${label}/${doc.id}] searchTokens -> [${tokens.join(', ')}]`);
    writes.push({ ref: doc.ref, searchTokens: tokens });
  }

  if (writes.length > 0) {
    console.log(
      `${APPLY ? '' : '[dry-run] '}${label}: ` +
        `${writes.length} de ${snap.size} documento(s) serão atualizados.`,
    );
    if (APPLY) await commitInChunks(writes);
  }

  return writes.length;
}

const TARGETS = {
  async admins() {
    return backfillCollection(await db.collection('admins').get(), 'admins', (data) =>
      buildSearchTokens(data.name, data.email),
    );
  },

  async companies() {
    return backfillCollection(
      await db.collection('companies').get(),
      'companies',
      (data) =>
        buildSearchTokens(
          data.displayName,
          data.legalInformation?.tradeName,
          data.contact?.email,
        ),
    );
  },

  async real_estates() {
    const companies = await db.collection('companies').get();
    let total = 0;
    for (const company of companies.docs) {
      total += await backfillCollection(
        await company.ref.collection('real_estates').get(),
        `companies/${company.id}/real_estates`,
        (data) => buildSearchTokens(data.code),
      );
    }
    return total;
  },

  async guides() {
    return backfillCollection(
      await db.collection('library').doc('hub').collection('guides').get(),
      'library/hub/guides',
      (data) => buildSearchTokens(data.name, data.intentTags, data.platformTags),
    );
  },

  async plans() {
    return backfillCollection(await db.collection('plans').get(), 'plans', (data) =>
      buildSearchTokens(data.name),
    );
  },

  async finance_transactions() {
    return backfillCollection(
      await db.collection('finance_transactions').get(),
      'finance_transactions',
      (data) => buildSearchTokens(data.companyName, data.subcategoryName, data.description),
    );
  },
};

async function main() {
  const names = ONLY ? [ONLY] : Object.keys(TARGETS);
  const invalid = names.filter((name) => !TARGETS[name]);
  if (invalid.length > 0) {
    console.error(
      `Coleção(ões) desconhecida(s): ${invalid.join(', ')}. Opções: ${Object.keys(TARGETS).join(', ')}.`,
    );
    process.exit(1);
  }

  let total = 0;
  for (const name of names) {
    total += await TARGETS[name]();
  }

  console.log(
    `\n${APPLY ? '✓ Concluído' : '[dry-run] Simulação concluída'}. ` +
      `${total} documento(s) atualizado(s).`,
  );

  if (!APPLY) {
    console.log('\nRode de novo com --apply para gravar de verdade.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
