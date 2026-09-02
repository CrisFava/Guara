import { httpsCallable } from 'firebase/functions';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type {
  RealEstate,
  RealEstateStatus,
  SaveRealEstateDTO,
} from 'frontend-shared/models/real-estate.model';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import { functions, storage } from 'frontend-shared/utils/firebase.util';

import type {
  ImportRealEstateResult,
  ImportRealEstateRow,
} from '@/utils/real-estate-spreadsheet';

export interface RealEstateListFilters {
  search?: string;
}

export default class RealEstateService {
  private static listCallable = httpsCallable<
    { companyId: string },
    RealEstate[]
  >(functions, 'listRealEstateHandler');

  private static listPageCallable = httpsCallable<
    { companyId: string } & PaginatedRequestDTO<RealEstateListFilters>,
    PaginatedResponseDTO<RealEstate>
  >(functions, 'listRealEstatePageHandler');

  private static saveCallable = httpsCallable<SaveRealEstateDTO, RealEstate>(
    functions,
    'saveRealEstateHandler',
  );

  private static deleteCallable = httpsCallable<
    { companyId: string; realEstateId: string },
    boolean
  >(functions, 'deleteRealEstateHandler');

  private static updateStatusCallable = httpsCallable<
    { companyId: string; realEstateId: string; status: RealEstateStatus },
    boolean
  >(functions, 'updateRealEstateStatusHandler');

  private static importCallable = httpsCallable<
    { companyId: string; rows: ImportRealEstateRow[] },
    ImportRealEstateResult
  >(functions, 'importRealEstateHandler');

  private static exportCallable = httpsCallable<
    { companyId: string },
    RealEstate[]
  >(functions, 'exportRealEstateHandler');

  static async listRealEstate(companyId: string): Promise<RealEstate[]> {
    const r = await this.listCallable({ companyId });
    return r.data;
  }

  static async listRealEstatePage(
    companyId: string,
    params: PaginatedRequestDTO<RealEstateListFilters>,
  ): Promise<PaginatedResponseDTO<RealEstate>> {
    const r = await this.listPageCallable({ companyId, ...params });
    return r.data;
  }

  static async saveRealEstate(data: SaveRealEstateDTO): Promise<RealEstate> {
    const r = await this.saveCallable(data);
    return r.data;
  }

  static async deleteRealEstate(
    companyId: string,
    realEstateId: string,
  ): Promise<void> {
    await this.deleteCallable({ companyId, realEstateId });
  }

  static async updateRealEstateStatus(
    companyId: string,
    realEstateId: string,
    status: RealEstateStatus,
  ): Promise<void> {
    await this.updateStatusCallable({ companyId, realEstateId, status });
  }

  static async importRealEstate(
    companyId: string,
    rows: ImportRealEstateRow[],
  ): Promise<ImportRealEstateResult> {
    const r = await this.importCallable({ companyId, rows });
    return r.data;
  }

  static async exportRealEstate(companyId: string): Promise<RealEstate[]> {
    const r = await this.exportCallable({ companyId });
    return r.data;
  }

  static async uploadImage(
    companyId: string,
    realEstateId: string,
    file: File,
  ): Promise<string> {
    const filename = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const storageRef = ref(
      storage,
      `client/${companyId}/real_estate/${realEstateId}/images/${filename}`,
    );
    await uploadBytes(storageRef, file);
    return getDownloadURL(storageRef);
  }
}
