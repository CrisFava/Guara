import { FaSpinner } from 'react-icons/fa';

interface InfiniteScrollStatusProps {
  /** Carregando a primeira página. */
  isLoading?: boolean;
  isFetchingNextPage?: boolean;
  hasNextPage?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Se a lista já tem itens — sem isso não faz sentido mostrar "fim da lista". */
  hasItems: boolean;
}

/** Rodapé de estado de uma lista com scroll infinito: loading, erro+retry, ou fim da lista. */
export function InfiniteScrollStatus({
  isLoading = false,
  isFetchingNextPage = false,
  hasNextPage = false,
  error,
  onRetry,
  hasItems,
}: InfiniteScrollStatusProps) {
  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-center text-[13px] text-text-sub">
        <span>Não foi possível carregar.</span>
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn-ghost-border">
            Tentar novamente
          </button>
        )}
      </div>
    );
  }

  if (isLoading || isFetchingNextPage) {
    return (
      <div className="flex items-center justify-center py-6">
        <FaSpinner size={18} className="animate-spin text-primary" />
      </div>
    );
  }

  if (hasItems && !hasNextPage) {
    return (
      <div className="flex justify-center py-4">
        <div className="h-1 w-1 rounded-full bg-border" />
      </div>
    );
  }

  return null;
}
