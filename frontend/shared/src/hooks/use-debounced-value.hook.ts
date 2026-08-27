import { useEffect, useState } from 'react';

/** Atrasa a propagação de `value` em `delayMs` — usado pra não disparar uma query a cada tecla digitada numa busca. */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);

  return debounced;
}
