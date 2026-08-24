import { httpsCallable } from 'firebase/functions';
import { functions } from 'frontend-shared/utils/firebase.util';

import type { SubmitReviewDTO } from '@/models/review.model';

export default class ReviewService {
  private static submitReviewCallable = httpsCallable<SubmitReviewDTO, void>(
    functions,
    'submitReviewHandler',
  );

  static async submitReview(dto: SubmitReviewDTO): Promise<void> {
    await this.submitReviewCallable(dto);
  }
}
