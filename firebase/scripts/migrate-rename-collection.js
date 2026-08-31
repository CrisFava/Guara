// Copia os documentos das coleções com nome antigo para o nome novo que o
// código já lê/escreve. Cobre as renomeações pendentes registradas em
// firebase/docs/DICTIONARY.md e as coleções marcadas como órfãs em
// firebase/docs/database/schema.json:
//
//   kanban_columns                          -> admin_tasks_board_columns
//   operational_kanban_columns              -> admin_tasks_board_columns
//   company_operational                     -> company_operationals
//   guides                                  -> library/hub/guides
//   companies/{id}/personal_tasks           -> companies/{id}/company_internal_tasks
//   companies/{id}/real_estate              -> companies/{id}/real_estates
//   task_categories/{id}/subcategories      -> task_categories/{id}/task_subcategories
//
// NÃO apaga a coleção de origem — conforme o processo do DICTIONARY.md, a
// antiga só deve ser removida manualmente depois de confirmar que o sistema
// está funcionando no nome novo.
//
// Idempotente: um documento que já existe no destino (mesmo id) é ignorado,
// nunca sobrescrito. Rodar de novo é seguro.
//
// Por padrão roda em modo --dry-run (só mostra o que mudaria). Passe --apply
// para gravar de verdade.
//
// Uso:
//   node scripts/migrate-rename-collection.js [--apply] [--only=<from>]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const BATCH_LIMIT = 450;

const serviceAccount = require(path.resolve(__dirname, 'serviceAccount.json'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

// `parent` ausente = coleção de raiz. `to` pode ser um caminho completo
// (segmentos ímpares = coleção) quando o destino muda de nível.
const RENAMES = [
  { from: 'kanban_columns', to: 'admin_tasks_board_columns' },
  { from: 'operational_kanban_columns', to: 'admin_tasks_board_columns' },
  { from: 'company_operational', to: 'company_operationals' },
  { from: 'guides', to: 'library/hub/guides' },
  {
    parent: 'companies',
    from: 'personal_tasks',
    to: 'company_internal_tasks',
    // company_internal_tasks exige `color`; personal_tasks tratava como opcional.
    transform: (data) => ({ ...data, color: data.color ?? '#ff6a00' }),
  },
  { parent: 'companies', from: 'real_estate', to: 'real_estates' },
  { parent: 'task_categories', from: 'subcategories', to: 'task_subcategories' },
];

async function commitInChunks(writes) {
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + BATCH_LIMIT)) {
      batch.set(write.ref, write.data);
    }
    await batch.commit();
  }
}

/** Resolve `to` — nome simples (irmão da origem) ou caminho completo. */
function resolveTarget(rename, sourceCollection) {
  if (rename.to.includes('/')) return db.collection(rename.to);
  if (rename.parent) return sourceCollection.parent.collection(rename.to);
  return db.collection(rename.to);
}

async function copyCollection(rename, sourceCollection, label) {
  const snap = await sourceCollection.get();
  if (snap.empty) return { copied: 0, skipped: 0 };

  const target = resolveTarget(rename, sourceCollection);
  const writes = [];
  let skipped = 0;

  for (const doc of snap.docs) {
    const targetRef = target.doc(doc.id);
    const existing = await targetRef.get();

    if (existing.exists) {
      skipped += 1;
      continue;
    }

    const data = rename.transform ? rename.transform(doc.data()) : doc.data();
    console.log(`[${label}/${doc.id}] -> ${targetRef.path}`);
    writes.push({ ref: targetRef, data });
  }

  if (APPLY) await commitInChunks(writes);
  return { copied: writes.length, skipped };
}

async function runRename(rename) {
  const label = rename.parent
    ? `${rename.parent}/{id}/${rename.from}`
    : rename.from;

  let copied = 0;
  let skipped = 0;

  if (rename.parent) {
    const parents = await db.collection(rename.parent).get();
    for (const parentDoc of parents.docs) {
      const result = await copyCollection(
        rename,
        parentDoc.ref.collection(rename.from),
        `${rename.parent}/${parentDoc.id}/${rename.from}`,
      );
      copied += result.copied;
      skipped += result.skipped;
    }
  } else {
    const result = await copyCollection(rename, db.collection(rename.from), label);
    copied = result.copied;
    skipped = result.skipped;
  }

  if (copied === 0 && skipped === 0) {
    console.log(`${label}: vazia, nada a fazer.`);
  } else {
    console.log(
      `${APPLY ? '' : '[dry-run] '}${label} -> ${rename.to}: ` +
        `${copied} documento(s) copiado(s), ${skipped} já existia(m) no destino.`,
    );
  }

  return copied;
}

async function main() {
  const targets = ONLY ? RENAMES.filter((r) => r.from === ONLY) : RENAMES;

  if (targets.length === 0) {
    console.error(`Nenhuma renomeação com from="${ONLY}".`);
    process.exit(1);
  }

  let total = 0;
  for (const rename of targets) {
    total += await runRename(rename);
    console.log('');
  }

  console.log(
    `${APPLY ? '✓ Concluído' : '[dry-run] Simulação concluída'}. ` +
      `${total} documento(s) no total.`,
  );
  if (APPLY) {
    console.log(
      'As coleções de origem foram mantidas. Apague-as manualmente só depois ' +
        'de confirmar que o sistema está funcionando nos nomes novos.',
    );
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
