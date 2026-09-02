export interface Review {
  reviewId: string;
  companyName: string;
  submitterName?: string;
  anonymous: boolean;
  stars: number;
  comment?: string;
  createdAt: number;
}
