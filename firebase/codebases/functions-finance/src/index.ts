import { setGlobalOptions } from "firebase-functions/options";

setGlobalOptions({ maxInstances: 10, minInstances: 0 });

export * from "./handlers/listTransactions";
export * from "./handlers/listTransactionsPage";
export * from "./handlers/saveTransaction";
export * from "./handlers/markTransactionPaid";
export * from "./handlers/unmarkTransactionPaid";
export * from "./handlers/deleteTransaction";
export * from "./handlers/listSubcategories";
export * from "./handlers/saveSubcategory";
export * from "./handlers/deleteSubcategory";
export * from "./handlers/listAccounts";
export * from "./handlers/saveAccount";
export * from "./handlers/deleteAccount";
export * from "./handlers/getAsaasSettings";
export * from "./handlers/saveAsaasSettings";
export * from "./handlers/importAsaasTransactions";
export * from "./handlers/getCompanyContractSummary";
export * from "./handlers/getFinanceSettings";
export * from "./handlers/saveFinanceSettings";
export * from "./handlers/getProLaboreSettings";
export * from "./handlers/saveProLaboreSettings";
export * from "./handlers/saveRecurringAccount";
export * from "./handlers/listRecurringAccounts";
export * from "./handlers/deleteRecurringAccount";

export * from "./triggers/onCompanyFinancialChanged";
export * from "./triggers/computeMonthlyProLabore.scheduler";
export * from "./triggers/importAsaasTransactions.scheduler";
