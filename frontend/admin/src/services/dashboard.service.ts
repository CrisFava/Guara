import { httpsCallable } from 'firebase/functions';
import { functions } from 'frontend-shared/utils/firebase.util';

export interface DashboardAttention {
  taskCount: number;
  staleCompanies: { companyId: string; displayName: string }[];
}

export default class DashboardService {
  private static getDashboardAttentionCallable = httpsCallable<
    void,
    DashboardAttention
  >(functions, 'getDashboardAttentionHandler');

  static async getDashboardAttention(): Promise<DashboardAttention> {
    const result = await this.getDashboardAttentionCallable();
    return result.data;
  }
}
