import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import ReviewService from '@/services/review.service';

const REVIEWS_PAGE_SIZE = 30;

export const reviewKeys = {
  all: ['reviews'] as const,
  lists: () => [...reviewKeys.all, 'list'] as const,
};

export const reviewsQueryOptions = () =>
  queryOptions({
    queryKey: reviewKeys.lists(),
    queryFn: () => ReviewService.listReviews(),
  });

/** Página da listagem de avaliações (infinite scroll). Sem filtros — a aba "esta semana"/"histórico" é aplicada no cliente sobre as páginas já carregadas. */
export const reviewsInfiniteQueryOptions = () =>
  infiniteQueryOptions({
    queryKey: [...reviewKeys.lists(), 'infinite'] as const,
    queryFn: ({ pageParam }) =>
      ReviewService.listReviewsPage({
        cursor: pageParam,
        limit: REVIEWS_PAGE_SIZE,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export function useDeleteReviewMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reviewId: string) => ReviewService.deleteReview(reviewId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });
}
