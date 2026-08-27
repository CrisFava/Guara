import { httpsCallable } from 'firebase/functions';
import type {
  AdminProfile,
  AdminAccessLevel,
} from 'frontend-shared/models/admin.model';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import type { UpdateAccountDTO } from 'frontend-shared/types/dtos/user.dto';
import type { AdminPermission } from 'frontend-shared/types/permissions.type';
import { functions } from 'frontend-shared/utils/firebase.util';

import UserService from '@/services/user.service';

export type UpdateAdminDTO = UpdateAccountDTO;

export interface AdminListFilters {
  search?: string;
}

export default class AdminService {
  private static listAdminsCallable = httpsCallable<void, AdminProfile[]>(
    functions,
    'listAdminsHandler',
  );

  private static listAdminsPageCallable = httpsCallable<
    PaginatedRequestDTO<AdminListFilters>,
    PaginatedResponseDTO<AdminProfile>
  >(functions, 'listAdminsPageHandler');

  private static updatePermissionsCallable = httpsCallable<
    { targetUid: string; permissions: AdminPermission[] },
    boolean
  >(functions, 'updateAdminPermissionsHandler');

  private static updateAccessLevelCallable = httpsCallable<
    { targetUid: string; accessLevel: AdminAccessLevel },
    boolean
  >(functions, 'updateAdminAccessLevelHandler');

  private static inviteAdminCallable = httpsCallable<
    { email: string },
    boolean
  >(functions, 'inviteAdminHandler');

  static async listAdmins(): Promise<AdminProfile[]> {
    const result = await this.listAdminsCallable();
    return result.data;
  }

  static async listAdminsPage(
    params: PaginatedRequestDTO<AdminListFilters>,
  ): Promise<PaginatedResponseDTO<AdminProfile>> {
    const result = await this.listAdminsPageCallable(params);
    return result.data;
  }

  static async updatePermissions(
    uid: string,
    permissions: AdminPermission[],
  ): Promise<void> {
    await this.updatePermissionsCallable({ targetUid: uid, permissions });
  }

  static async updateAccessLevel(
    uid: string,
    accessLevel: AdminAccessLevel,
  ): Promise<void> {
    await this.updateAccessLevelCallable({ targetUid: uid, accessLevel });
  }

  static async updateAdmin(data: UpdateAdminDTO): Promise<void> {
    await UserService.updateAccount(data);
  }

  static async deleteAdmin(uid: string): Promise<void> {
    await UserService.deleteAccount({ targetId: uid });
  }

  static async inviteAdmin(email: string): Promise<void> {
    await this.inviteAdminCallable({ email });
  }
}
