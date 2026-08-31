import { Timestamp } from "firebase-admin/firestore";

export interface AdminDocument {
  name: string;

  email: string;
  phone?: string;

  /** Prefixos por palavra de name/email, gerados por `buildSearchTokens` — usado pra busca livre via `array-contains`. */
  searchTokens?: string[];

  createdAt: Timestamp;
  updatedAt: Timestamp;

  fcmTokens?: string[];
}
