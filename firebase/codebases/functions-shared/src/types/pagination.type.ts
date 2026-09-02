/** Requisição de uma página de lista. `cursor` é opaco — o cliente só ecoa de volta o `nextCursor` que recebeu, nunca o interpreta. */
export interface PaginatedRequest<TFilters = Record<string, unknown>> {
  cursor?: string | null;
  limit: number;
  filters?: TFilters;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}
