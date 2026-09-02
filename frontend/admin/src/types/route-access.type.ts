import type { AdminPermission } from 'frontend-shared/types/permissions.type';

export interface RouteAccessLevel {
  minAccessLevel: 'admin' | 'owner';
  permissions?: AdminPermission[];
}
