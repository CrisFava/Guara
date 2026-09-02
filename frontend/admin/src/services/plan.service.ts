import { httpsCallable } from 'firebase/functions';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import { functions } from 'frontend-shared/utils/firebase.util';

import type { Plan, SavePlanDTO } from '@/models/plan.model';

export interface PlanListFilters {
  search?: string;
}

export default class PlanService {
  private static listPlansCallable = httpsCallable<void, Plan[]>(
    functions,
    'listPlansHandler',
  );

  private static listPlansPageCallable = httpsCallable<
    PaginatedRequestDTO<PlanListFilters>,
    PaginatedResponseDTO<Plan>
  >(functions, 'listPlansPageHandler');

  private static savePlanCallable = httpsCallable<SavePlanDTO, Plan>(
    functions,
    'savePlanHandler',
  );

  private static deletePlanCallable = httpsCallable<{ planId: string }, void>(
    functions,
    'deletePlanHandler',
  );

  static async listPlans(): Promise<Plan[]> {
    const r = await this.listPlansCallable();
    return r.data;
  }

  static async listPlansPage(
    params: PaginatedRequestDTO<PlanListFilters>,
  ): Promise<PaginatedResponseDTO<Plan>> {
    const r = await this.listPlansPageCallable(params);
    return r.data;
  }

  static async savePlan(dto: SavePlanDTO): Promise<Plan> {
    const r = await this.savePlanCallable(dto);
    return r.data;
  }

  static async deletePlan(planId: string): Promise<void> {
    await this.deletePlanCallable({ planId });
  }
}
