import { httpsCallable } from 'firebase/functions';
import { functions } from 'frontend-shared/utils/firebase.util';

import type { Review } from '@/models/review.model';

export default class ReviewService {
  private static listReviewsCallable = httpsCallable<void, Review[]>(
    functions,
    'listReviewsHandler',
  );

  private static deleteReviewCallable = httpsCallable<
    { reviewId: string },
    void
  >(functions, 'deleteReviewHandler');

  static async listReviews(): Promise<Review[]> {
    const r = await this.listReviewsCallable();
    return r.data;
  }

  static async deleteReview(reviewId: string): Promise<void> {
    await this.deleteReviewCallable({ reviewId });
  }
}
