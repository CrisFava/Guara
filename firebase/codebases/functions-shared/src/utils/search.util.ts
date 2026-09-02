const MAX_PREFIX_LENGTH = 20;

/**
 * Gera os prefixos (até `MAX_PREFIX_LENGTH` caracteres) de cada palavra dos
 * campos recebidos, em minúsculas. O resultado vira o campo denormalizado
 * `searchTokens` do documento, consultável com `where("searchTokens",
 * "array-contains", termoDigitado)` — o Firestore não tem operador
 * "contains", só dá pra indexar por prefixo. Troca "substring em qualquer
 * lugar do texto" por "prefixo de qualquer palavra do texto" (buscar "silva"
 * ainda acha "João Silva"; buscar "ilva" no meio da palavra não acha mais).
 */
export function buildSearchTokens(
  ...fields: (string | string[] | null | undefined)[]
): string[] {
  const tokens = new Set<string>();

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
