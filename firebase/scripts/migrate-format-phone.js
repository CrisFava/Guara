// Reformata os telefones já salvos para a máscara canônica que o código agora
// grava — `(11) 99999-9999` para celular (11 dígitos) e `(11) 9999-9999` para
// fixo (10):
//
//   admins/{uid}.phone
//   company_users/{uid}.phone
//   companies/{id}.contact.phone
//   companies/{id}/leads/{id}.phone
//   companies/{id}/real_estates/{id}.owner.phone
//
// Até então `UserSchema` gravava admins e usuários de empresa SEM máscara
// (stripMask), enquanto o resto do sistema gravava COM. Ver a seção de
// telefone em firebase/docs/DICTIONARY.md.
//
// Idempotente: um telefone que já está no formato canônico é ignorado. Valores
// com uma quantidade de dígitos que não seja 10 nem 11 (ex.: número
// internacional vindo do webhook de Lead Ads) são preservados intactos e
// listados no final para conferência manual.
//
// Por padrão roda em modo --dry-run (só mostra o que mudaria). Passe --apply
// para gravar de verdade.
//
// Uso:
//   node scripts/migrate-format-phone.js [--apply]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const BATCH_LIMIT = 450;

const serviceAccount = require(path.resolve(__dirname, 'serviceAccount.json'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

const skipped = [];

/** Espelha maskPhone de functions-shared/src/validations/mask.util.ts. */
function maskPhone(value) {
  const digits = String(value).replace(/\D/g, '');

  if (digits.length === 11) {
    return digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  }
  if (digits.length === 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }

  return value;
}

async function commitInChunks(writes) {
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + BATCH_LIMIT)) {
      batch.update(write.ref, write.data);
    }
    await batch.commit();
  }
}

/**
 * `fieldPath` usa notação de ponto ("contact.phone") tanto pra ler quanto pro
 * batch.update — o Firestore já entende caminho aninhado no update.
 */
function readNested(data, fieldPath) {
  return fieldPath.split('.').reduce((acc, key) => acc?.[key], data);
}

async function formatCollection(snap, label, fieldPath) {
  const writes = [];

  for (const doc of snap.docs) {
    const current = readNested(doc.data(), fieldPath);
    if (typeof current !== 'string' || current === '') continue;

    const digits = current.replace(/\D/g, '');
    if (digits.length !== 10 && digits.length !== 11) {
      skipped.push(`${label}/${doc.id} (${fieldPath}): "${current}"`);
      continue;
    }

    const masked = maskPhone(current);
    if (masked === current) continue;

    console.log(`[${label}/${doc.id}] ${fieldPath}: "${current}" -> "${masked}"`);
    writes.push({ ref: doc.ref, data: { [fieldPath]: masked } });
  }

  if (writes.length > 0) {
    console.log(
      `${APPLY ? '' : '[dry-run] '}${label}: ` +
        `${writes.length} de ${snap.size} documento(s) serão reformatados.`,
    );
    if (APPLY) await commitInChunks(writes);
  }

  return writes.length;
}

async function main() {
  let total = 0;

  total += await formatCollection(
    await db.collection('admins').get(),
    'admins',
    'phone',
  );
  total += await formatCollection(
    await db.collection('company_users').get(),
    'company_users',
    'phone',
  );

  const companies = await db.collection('companies').get();
  total += await formatCollection(companies, 'companies', 'contact.phone');

  for (const company of companies.docs) {
    total += await formatCollection(
      await company.ref.collection('leads').get(),
      `companies/${company.id}/leads`,
      'phone',
    );
    total += await formatCollection(
      await company.ref.collection('real_estates').get(),
      `companies/${company.id}/real_estates`,
      'owner.phone',
    );
  }

  console.log(
    `\n${APPLY ? '✓ Concluído' : '[dry-run] Simulação concluída'}. ` +
      `${total} telefone(s) reformatado(s).`,
  );

  if (skipped.length > 0) {
    console.log(
      `\n${skipped.length} valor(es) preservado(s) por não ter 10 nem 11 ` +
        'dígitos — confira manualmente:',
    );
    for (const entry of skipped) console.log(`  - ${entry}`);
  }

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
