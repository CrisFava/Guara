import type { AdminPermission } from 'frontend-shared/types/permissions.type';
import type { ElementType } from 'react';


export type AdminModule = {
  icon: ElementType;
  label: string;
  description: string;
  to?: string;
  soon?: boolean;
  permission?: AdminPermission;
};

export type Section = {
  label: string;
  description: string;
  modules: AdminModule[];
};
