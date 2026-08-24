import {
  BUSINESS_TYPES,
  BUSINESS_TYPE_LABELS,
  PROPERTY_TYPES,
  PROPERTY_TYPE_LABELS,
  PURPOSES,
  PURPOSE_LABELS,
} from 'frontend-shared/models/lead.model';
import { Controller, useFormContext, useWatch } from 'react-hook-form';

import type { FormValues } from './lead-drawer.component';

import { FormInput } from '@/components/ui/form-input.component';
import { FormSelect } from '@/components/ui/form-select.component';

export function LeadBusinessTab() {
  const { register, control } = useFormContext<FormValues>();

  const businessType = useWatch({ control, name: 'businessType' });
  const propertyType = useWatch({ control, name: 'propertyType' });

  return (
    <div className="space-y-4">
      <Controller
        name="businessType"
        control={control}
        render={({ field }) => (
          <FormSelect label="Tipo do negócio *" {...field}>
            {BUSINESS_TYPES.map((t) => (
              <option key={t} value={t}>
                {BUSINESS_TYPE_LABELS[t]}
              </option>
            ))}
          </FormSelect>
        )}
      />
      {businessType === 'outro' && (
        <FormInput
          label="Especifique o tipo de negócio"
          {...register('businessTypeOther')}
        />
      )}

      <Controller
        name="propertyType"
        control={control}
        render={({ field }) => (
          <FormSelect label="Tipo do imóvel" {...field}>
            <option value="">Selecione...</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROPERTY_TYPE_LABELS[t]}
              </option>
            ))}
          </FormSelect>
        )}
      />
      {propertyType === 'outro' && (
        <FormInput
          label="Especifique o tipo de imóvel"
          {...register('propertyTypeOther')}
        />
      )}

      <Controller
        name="purpose"
        control={control}
        render={({ field }) => (
          <FormSelect label="Finalidade" {...field}>
            <option value="">Selecione...</option>
            {PURPOSES.map((p) => (
              <option key={p} value={p}>
                {PURPOSE_LABELS[p]}
              </option>
            ))}
          </FormSelect>
        )}
      />
    </div>
  );
}
