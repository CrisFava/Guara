import { useCallback, useEffect, useRef } from 'react';

interface UseInfiniteScrollSentinelParams {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  /** Distância da borda do viewport em que a próxima página já é disparada. */
  rootMargin?: string;
}

/**
 * Callback ref que observa um elemento sentinela (última linha/card de uma
 * lista) e chama `fetchNextPage` quando ele entra na viewport. É um callback
 * ref (não `useRef` + `useEffect`) pra re-anexar o `IntersectionObserver`
 * sempre que o nó sentinela muda — robusto a listas que trocam de estado
 * (loading/erro/fim) e recriam o elemento em posições diferentes da árvore.
 */
export function useInfiniteScrollSentinel({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  rootMargin = '200px',
}: UseInfiniteScrollSentinelParams): {
  sentinelRef: (node: HTMLElement | null) => void;
} {
  const observerRef = useRef<IntersectionObserver | null>(null);

  const sentinelRef = useCallback(
    (node: HTMLElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;

      if (!node) {
        return;
      }

      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        },
        { rootMargin },
      );
      observer.observe(node);
      observerRef.current = observer;
    },
    [hasNextPage, isFetchingNextPage, fetchNextPage, rootMargin],
  );

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return { sentinelRef };
}
