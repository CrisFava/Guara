/** Espelha `PaginatedRequest`/`PaginatedResponse` de functions-shared — pacotes separados, sem import cruzado, só precisam ficar compatíveis na serialização. */
export interface PaginatedRequestDTO<TFilters = Record<string, unknown>> {
  cursor?: string | null;
  limit: number;
  filters?: TFilters;
}

export interface PaginatedResponseDTO<T> {
  items: T[];
  nextCursor: string | null;
}
