import {
  createFileRoute,
  redirect,
  useNavigate,
  Link,
} from '@tanstack/react-router';
import { useAuth } from 'frontend-shared/contexts/auth.context';
import { getSessionUser } from 'frontend-shared/server/session';
import type { CompleteAccountDTO } from 'frontend-shared/types/dtos/user.dto';
import { loadFielErrors } from 'frontend-shared/utils/loadFieldErrors.util';
import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';

import { AuthLayout } from '@/components/auth/auth-layout.component';
import { FormInput } from '@/components/ui/form-input.component';
import { PhoneInput } from '@/components/ui/phone-input.component';
import { Spinner } from '@/components/ui/spinner.component';
import { useCompleteAccountMutation } from '@/queries/user.queries';


interface CompleteAccountFormValues extends CompleteAccountDTO {
  agreedToPrivacyPolicy: boolean;
}

function getRedirectPath(accessLevel?: string): string {
  if (accessLevel === 'user') {
    return '/user/mycompany';
  }
  return '/';
}

export const Route = createFileRoute('/auth/complete-account')({
  component: SignUpPage,
  beforeLoad: async () => {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      throw redirect({ to: '/auth/signin' });
    }
    return { sessionUser };
  },
});

function SignUpPage() {
  const navigate = useNavigate();
  const completeAccount = useCompleteAccountMutation();

  const { claims, userProfile: profile, isLoadingProfile } = useAuth();

  useEffect(() => {
    if (!isLoadingProfile && claims && profile) {
      navigate({ to: getRedirectPath(claims.accessLevel) });
    }
  }, [claims, profile, isLoadingProfile, navigate]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
    setError,
  } = useForm<CompleteAccountFormValues>();

  const onSubmit = async ({
    agreedToPrivacyPolicy: _agreedToPrivacyPolicy,
    ...data
  }: CompleteAccountFormValues) => {
    const result = await completeAccount.mutateAsync(data);
    if (result.fieldErrors) {
      loadFielErrors(result.fieldErrors, setError);
    }
  };

  if (!claims) {
    return null;
  }

  return (
    <AuthLayout>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
        noValidate
      >
        <FormInput
          label="Nome completo"
          type="text"
          placeholder="Seu nome"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name', {
            required: 'Nome obrigatório',
            minLength: {
              value: 2,
              message: 'Nome muito curto',
            },
          })}
        />

        <Controller
          name="phone"
          control={control}
          render={({ field }) => (
            <PhoneInput
              label="Celular"
              error={errors.phone?.message}
              {...field}
            />
          )}
        />

        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-2 text-[12.5px] text-text-sub">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-orange"
              {...register('agreedToPrivacyPolicy', {
                required: 'É preciso concordar com a Política de Privacidade',
              })}
            />
            <span>
              Li e concordo com a{' '}
              <Link
                to="/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-orange hover:underline"
              >
                Política de Privacidade
              </Link>
            </span>
          </label>
          {errors.agreedToPrivacyPolicy?.message && (
            <span className="text-[11px] text-danger">
              {errors.agreedToPrivacyPolicy.message}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={completeAccount.isPending}
          className="btn-auth"
        >
          {!completeAccount.isPending ? (
            <>Concluir cadastro</>
          ) : (
            <span className="flex items-center justify-center gap-2">
              <Spinner size={16} />
              Registrando informações...
            </span>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
