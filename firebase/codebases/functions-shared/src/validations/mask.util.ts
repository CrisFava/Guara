export function stripMask(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Formato canônico de telefone salvo no banco: `(11) 99999-9999` para celular
 * (11 dígitos) e `(11) 9999-9999` para fixo (10). Aceita entrada mascarada ou
 * só dígitos — normaliza os dois pro mesmo resultado, então é idempotente.
 *
 * Espelha `formatPhone` em frontend/shared/src/formatters/formatPhone.ts —
 * mantenha os dois em sincronia. Qualquer outra quantidade de dígitos (ex.:
 * número internacional vindo de integração) é devolvida sem alteração, pra
 * não corromper o que a função não sabe formatar.
 */
export function maskPhone(value: string): string {
  const digits = stripMask(value);

  if (digits.length === 11) {
    return digits.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  }
  if (digits.length === 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  }

  return value;
}
