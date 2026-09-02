export const PLAN_BILLING_TYPES = ['mrr', 'tcv'] as const;
export type PlanBillingType = (typeof PLAN_BILLING_TYPES)[number];

export const PLAN_BILLING_TYPE_LABELS: Record<PlanBillingType, string> = {
  mrr: 'Mensal (MRR)',
  tcv: 'Projeto único (TCV)',
};

export const PLAN_FEATURES = [
  'schedule',
  'crm',
  'real-estate',
  'library',
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];

export const PLAN_FEATURE_LABELS: Record<PlanFeature, string> = {
  schedule: 'Cronograma',
  crm: 'CRM',
  'real-estate': 'Imóveis',
  library: 'Conteúdos',
};

export interface Plan {
  planId: string;
  name: string;
  billingType: PlanBillingType;
  value: number;
  features: PlanFeature[];
  taskLimit: number;
  createdAt: number;
  updatedAt: number;
}

export interface SavePlanDTO {
  planId?: string;
  name: string;
  billingType: PlanBillingType;
  value: number;
  features: PlanFeature[];
  taskLimit: number;
}
