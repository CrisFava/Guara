import { httpsCallable } from 'firebase/functions';
import type {
  AuditLogModel,
  WorkspaceAuditLogModel,
} from 'frontend-shared/models/audit.model';
import type {
  CompanyOperationalRecord,
  SaveCompanyOperationalDTO,
} from 'frontend-shared/models/company-operational.model';
import type {
  Company,
  SaveCompanyDTO,
} from 'frontend-shared/models/company.model';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import { functions } from 'frontend-shared/utils/firebase.util';

export interface CompanyListFilters {
  search?: string;
  stage?: 'todos' | 'inativos';
}

export default class CompanyService {
  private static listCompaniesCallable = httpsCallable<void, Company[]>(
    functions,
    'listCompaniesHandler',
  );

  private static listCompaniesPageCallable = httpsCallable<
    PaginatedRequestDTO<CompanyListFilters>,
    PaginatedResponseDTO<Company>
  >(functions, 'listCompaniesPageHandler');

  private static getCompanyCallable = httpsCallable<
    { companyId: string },
    Company
  >(functions, 'getCompanyHandler');

  private static saveCompanyCallable = httpsCallable<SaveCompanyDTO, boolean>(
    functions,
    'saveCompanyHandler',
  );

  private static deleteCompanyCallable = httpsCallable<
    { companyId: string },
    boolean
  >(functions, 'deleteCompanyHandler');

  private static listAuditLogsCallable = httpsCallable<
    { companyId: string },
    AuditLogModel[]
  >(functions, 'listAuditLogsHandler');

  private static listWorkspaceAuditLogsCallable = httpsCallable<
    PaginatedRequestDTO<{ companyIds?: string[] }>,
    PaginatedResponseDTO<WorkspaceAuditLogModel>
  >(functions, 'listWorkspaceAuditLogsHandler');

  private static getCompanyOperationalRecordCallable = httpsCallable<
    { companyId: string },
    CompanyOperationalRecord
  >(functions, 'getCompanyOperationalRecordHandler');

  private static saveCompanyOperationalRecordCallable = httpsCallable<
    SaveCompanyOperationalDTO,
    boolean
  >(functions, 'saveCompanyOperationalRecordHandler');

  static async listCompanies(): Promise<Company[]> {
    const result = await this.listCompaniesCallable();
    return result.data;
  }

  static async listCompaniesPage(
    params: PaginatedRequestDTO<CompanyListFilters>,
  ): Promise<PaginatedResponseDTO<Company>> {
    const result = await this.listCompaniesPageCallable(params);
    return result.data;
  }

  static async getCompany(companyId: string): Promise<Company> {
    const result = await this.getCompanyCallable({ companyId });
    return result.data;
  }

  static async saveCompany(data: SaveCompanyDTO): Promise<void> {
    await this.saveCompanyCallable(data);
  }

  static async deleteCompany(companyId: string): Promise<void> {
    await this.deleteCompanyCallable({ companyId });
  }

  static async listAuditLogs(companyId: string): Promise<AuditLogModel[]> {
    const result = await this.listAuditLogsCallable({ companyId });
    return result.data;
  }

  static async listWorkspaceAuditLogsPage(
    params: PaginatedRequestDTO<{ companyIds?: string[] }>,
  ): Promise<PaginatedResponseDTO<WorkspaceAuditLogModel>> {
    const result = await this.listWorkspaceAuditLogsCallable(params);
    return result.data;
  }

  static async getOperationalRecord(
    companyId: string,
  ): Promise<CompanyOperationalRecord> {
    const result = await this.getCompanyOperationalRecordCallable({
      companyId,
    });
    return result.data;
  }

  static async saveOperationalRecord(
    data: SaveCompanyOperationalDTO,
  ): Promise<void> {
    await this.saveCompanyOperationalRecordCallable(data);
  }
}
