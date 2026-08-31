// Unifica `formatTags` em `platformTags` nos guias já cadastrados.
//
// A tela de guia passou a ter um único campo de "plataforma e formato de
// gravação" (`platformTags`); `formatTags` saiu do schema do saveGuide e não
// é mais lido por nenhuma parte do código, mas continua gravado em documentos
// antigos. Este script move os valores e remove o campo morto.
//
// Roda em library/hub/guides (caminho vivo). Se a coleção órfã `guides` da
// raiz ainda existir, rode antes o migrate-rename-collection.js.
//
// Idempotente: um guia sem `formatTags` é ignorado; valores que já estão em
// `platformTags` não são duplicados.
//
// Por padrão roda em modo --dry-run (só mostra o que mudaria). Passe --apply
// para gravar de verdade.
//
// Uso:
//   node scripts/migrate-merge-guide-tags.js [--apply]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const BATCH_LIMIT = 450;

const serviceAccount = require(path.resolve(__dirname, 'serviceAccount.json'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function commitInChunks(writes) {
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + BATCH_LIMIT)) {
      batch.update(write.ref, write.data);
    }
    await batch.commit();
  }
}

async function main() {
  const snap = await db.collection('library/hub/guides').get();
  const writes = [];

  for (const doc of snap.docs) {
    const data = doc.data();
    const formatTags = data.formatTags;

    if (formatTags === undefined) continue;

    const platformTags = Array.isArray(data.platformTags)
      ? data.platformTags
      : [];
    const incoming = Array.isArray(formatTags) ? formatTags : [];
    const merged = [...new Set([...platformTags, ...incoming])];

    const added = merged.length - platformTags.length;
    console.log(
      `[guides/${doc.id}] ${data.label ?? doc.id}: ` +
        `+${added} tag(s) em platformTags, remove formatTags`,
    );

    writes.push({
      ref: doc.ref,
      data: { platformTags: merged, formatTags: FieldValue.delete() },
    });
  }

  console.log(
    `\n${APPLY ? '' : '[dry-run] '}` +
      `${writes.length} de ${snap.size} guia(s) serão atualizados.`,
  );

  if (APPLY) {
    await commitInChunks(writes);
    console.log('✓ Concluído.');
  } else {
    console.log('Rode de novo com --apply para gravar de verdade.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
