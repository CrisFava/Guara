import { setGlobalOptions } from "firebase-functions/options";

setGlobalOptions({ maxInstances: 10, minInstances: 0 });

export * from "./handlers/listCompanies";
export * from "./handlers/listCompaniesPage";
export * from "./handlers/getCompany";
export * from "./handlers/saveCompany";
export * from "./handlers/deleteCompany";
export * from "./handlers/listAuditLogs";
export * from "./handlers/listWorkspaceAuditLogs";
export * from "./handlers/listContractedServices";
export * from "./handlers/saveContractedService";
export * from "./handlers/getCompanyOperationalRecord";
export * from "./handlers/saveCompanyOperationalRecord";
