import { useSuspenseQuery } from '@tanstack/react-query';
import { formatDateLong } from 'frontend-shared/formatters/formatDate';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'react-toastify';

import { Badge } from '@/components/ui/badge.component';
import { FormSelect } from '@/components/ui/form-select.component';
import { Spinner } from '@/components/ui/spinner.component';
import {
  INTEGRATION_ENVIRONMENT_LABELS,
  INTEGRATION_ENVIRONMENTS,
} from '@/models/finance.model';
import type { IntegrationEnvironment } from '@/models/finance.model';
import {
  asaasSettingsQueryOptions,
  useImportAsaasTransactionsMutation,
  useSaveAsaasSettingsMutation,
} from '@/queries/finance.queries';

interface FormValues {
  environment: '' | IntegrationEnvironment;
}

export function IntegrationsSettingsPanel() {
  const { data: asaasSettings } = useSuspenseQuery(asaasSettingsQueryOptions());
  const saveAsaasSettings = useSaveAsaasSettingsMutation();
  const importAsaasTransactions = useImportAsaasTransactionsMutation();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: { environment: asaasSettings.environment ?? 'sandbox' },
  });

  const onSubmit = (values: FormValues) => {
    saveAsaasSettings.mutate(
      { environment: values.environment as IntegrationEnvironment },
      {
        onSuccess: () => {
          toast.success('Configuração do Asaas salva!');
        },
      },
    );
  };

  const handleImport = () => {
    importAsaasTransactions.mutate(undefined, {
      onSuccess: ({ imported, skipped }) => {
        toast.success(
          `${imported} entrada(s) importada(s), ${skipped} já existiam.`,
        );
      },
    });
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <h2 className="text-[13px] font-bold text-text">Integrações</h2>
      <p className="mb-1 text-[12px] text-text-muted">
        Credenciais de integrações externas usadas pelo módulo financeiro.
      </p>

      <div className="flex flex-wrap gap-4">
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="min-w-70 max-w-sm flex-1 space-y-4 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-text">Asaas</h2>
            <Badge variant={asaasSettings.configured ? 'success' : 'default'}>
              {asaasSettings.configured ? 'Configurado' : 'Não configurado'}
            </Badge>
          </div>

          {asaasSettings.configured && asaasSettings.updatedAt && (
            <p className="text-[11px] text-text-muted">
              Ambiente atual:{' '}
              {INTEGRATION_ENVIRONMENT_LABELS[asaasSettings.environment!]}
              {' · '}
              Atualizado em {formatDateLong(asaasSettings.updatedAt)}
            </p>
          )}

          <p className="text-[11px] text-text-muted">
            A chave de API é configurada via variável de ambiente do servidor
            (ASAAS_API_KEY) e não pode ser editada por aqui.
          </p>

          <Controller
            name="environment"
            control={control}
            rules={{ required: 'Ambiente obrigatório' }}
            render={({ field }) => (
              <FormSelect
                label="Ambiente *"
                error={errors.environment?.message}
                {...field}
              >
                {INTEGRATION_ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {INTEGRATION_ENVIRONMENT_LABELS[env]}
                  </option>
                ))}
              </FormSelect>
            )}
          />

          <button
            type="submit"
            disabled={saveAsaasSettings.isPending}
            className="btn-primary w-full justify-center"
          >
            {saveAsaasSettings.isPending && <Spinner size={12} />}
            Salvar
          </button>
        </form>

        {asaasSettings.configured && (
          <div className="min-w-70 max-w-sm flex-1 space-y-3 rounded-xl border border-border bg-card p-5">
            <h2 className="text-[13px] font-bold text-text">
              Importar dados do Asaas
            </h2>
            <p className="text-[11px] text-text-muted">
              Importa as entradas do extrato da conta Asaas pra Financeiro →
              Lançamentos. Uma sincronização automática também roda a cada
              hora — o botão abaixo é útil pra trazer um histórico maior na
              primeira vez ou forçar uma importação avulsa.
            </p>
            <button
              type="button"
              onClick={handleImport}
              disabled={importAsaasTransactions.isPending}
              className="btn-primary w-full justify-center"
            >
              {importAsaasTransactions.isPending && <Spinner size={12} />}
              Importar agora
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
