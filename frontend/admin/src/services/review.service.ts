import { httpsCallable } from 'firebase/functions';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import { functions } from 'frontend-shared/utils/firebase.util';

import type { Review } from '@/models/review.model';

export default class ReviewService {
  private static listReviewsCallable = httpsCallable<void, Review[]>(
    functions,
    'listReviewsHandler',
  );

  private static listReviewsPageCallable = httpsCallable<
    PaginatedRequestDTO<Record<string, never>>,
    PaginatedResponseDTO<Review>
  >(functions, 'listReviewsPageHandler');

  private static deleteReviewCallable = httpsCallable<
    { reviewId: string },
    void
  >(functions, 'deleteReviewHandler');

  static async listReviews(): Promise<Review[]> {
    const r = await this.listReviewsCallable();
    return r.data;
  }

  static async listReviewsPage(
    params: PaginatedRequestDTO<Record<string, never>>,
  ): Promise<PaginatedResponseDTO<Review>> {
    const result = await this.listReviewsPageCallable(params);
    return result.data;
  }

  static async deleteReview(reviewId: string): Promise<void> {
    await this.deleteReviewCallable({ reviewId });
  }
}
