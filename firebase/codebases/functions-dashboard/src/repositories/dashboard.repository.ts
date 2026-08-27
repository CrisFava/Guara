import { Timestamp } from "firebase-admin/firestore";
import { database } from "functions-shared";

/**
 * Reads `tasks`/`companies` (top-level, owned by functions-task/functions-company)
 * directly with a `select()` projection — same pattern CompanyRepository.deleteCompany
 * uses for cross-cutting reads, since codebases are separate deploy units that don't
 * import each other's repositories.
 */
interface TaskActivityRow {
  companyId: string;
  status: string;
  dueDate?: Timestamp;
  assignedTo?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export class DashboardRepository {
  static async listTaskActivityRows(): Promise<TaskActivityRow[]> {
    const snap = await database
      .collection("tasks")
      .select("companyId", "status", "dueDate", "assignedTo", "createdAt", "updatedAt")
      .get();

    return snap.docs.map((doc) => doc.data() as TaskActivityRow);
  }

  static async listCompanyActivityRows(): Promise<
    {
      companyId: string;
      displayName: string;
      companyStage: string;
      createdAt?: Timestamp;
    }[]
  > {
    const snap = await database
      .collection("companies")
      .select("displayName", "companyStage", "createdAt")
      .get();

    return snap.docs.map((doc) => {
      const data = doc.data();
      return {
        companyId: doc.id,
        displayName: data.displayName as string,
        companyStage: data.companyStage as string,
        createdAt: data.createdAt as Timestamp | undefined,
      };
    });
  }
}
