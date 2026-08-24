import {
  DEAL_STATUS_LABELS,
  DEAL_STATUSES,
  type BusinessType,
  type CrmOrigin,
  type CrmTag,
  type DealStatus,
  type Lead,
  type LeadPreference,
  type PaymentMethod,
  type PropertyType,
  type Purpose,
  type SaveLeadDTO,
  type Temperature,
} from 'frontend-shared/models/lead.model';
import type { UserProfile } from 'frontend-shared/models/user-profile.model';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { MdClose, MdDeleteOutline } from 'react-icons/md';
import { toast } from 'react-toastify';

import { LeadDealStatusModal } from './lead-deal-status-modal.component';
import { LeadBusinessTab } from './lead-drawer-business-tab.component';
import { LeadContactTab } from './lead-drawer-contact-tab.component';
import { LeadProfileTab } from './lead-drawer-profile-tab.component';
import { LeadQualificationTab } from './lead-drawer-qualification-tab.component';

import { ConfirmDeleteModal } from '@/components/layout/confirm-delete-modal.component';
import { Spinner } from '@/components/ui/spinner.component';
import { Tabs, type Tab } from '@/components/ui/tabs.component';
import {
  useDeleteLeadMutation,
  useSaveLeadMutation,
  useUpdateLeadDealStatusMutation,
} from '@/queries/company-crm.queries';

export interface FormValues {
  name: string;
  phone: string;
  email: string;
  originId: string;
  referredBy: string;
  tagIds: string[];
  assignedTo: string[];
  notes: string;

  businessType: BusinessType;
  businessTypeOther: string;
  propertyType: PropertyType | '';
  propertyTypeOther: string;
  purpose: Purpose | '';

  city: string;
  state: string;
  neighborhoods: { value: string }[];
  acceptsNearbyNeighborhoods: boolean;
  priceMin: number;
  priceMax: number;
  propertySizeM2: string;
  bedrooms: string;
  suites: string;
  parkingSpots: string;
  floor: string;
  preferences: LeadPreference[];

  paymentMethod: PaymentMethod | '';
  hasApprovedOrSimulatedCredit: boolean;
  decidesAlone: boolean;
  decidesWith: string;
  consultedOtherRealtor: boolean;
  temperature: Temperature | '';
}

export const MAX_PRICE = 1_000_000_000;

const TABS: Tab[] = [
  { id: 'contact', label: 'Contato' },
  { id: 'business', label: 'Negócio' },
  { id: 'profile', label: 'Perfil de busca' },
  { id: 'qualification', label: 'Qualificação' },
];

const TAB_ERROR_FIELDS: Record<string, (keyof FormValues)[]> = {
  contact: ['name', 'phone', 'originId'],
  business: [],
  profile: ['priceMax'],
  qualification: [],
};

function toFormValues(lead?: Lead): FormValues {
  return {
    name: lead?.name ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    originId: lead?.originId ?? '',
    referredBy: lead?.referredBy ?? '',
    tagIds: lead?.tagIds ?? [],
    assignedTo: lead?.assignedTo ?? [],
    notes: lead?.notes ?? '',

    businessType: lead?.businessType ?? 'compra',
    businessTypeOther: lead?.businessTypeOther ?? '',
    propertyType: lead?.propertyType ?? '',
    propertyTypeOther: lead?.propertyTypeOther ?? '',
    purpose: lead?.purpose ?? '',

    city: lead?.city ?? '',
    state: lead?.state ?? '',
    neighborhoods: (lead?.neighborhoods && lead.neighborhoods.length > 0
      ? lead.neighborhoods
      : ['']
    ).map((value) => ({ value })),
    acceptsNearbyNeighborhoods: lead?.acceptsNearbyNeighborhoods ?? false,
    priceMin: lead?.priceMin ?? 0,
    priceMax: lead?.priceMax ?? MAX_PRICE,
    propertySizeM2: lead?.propertySizeM2?.toString() ?? '',
    bedrooms: lead?.bedrooms?.toString() ?? '',
    suites: lead?.suites?.toString() ?? '',
    parkingSpots: lead?.parkingSpots?.toString() ?? '',
    floor: lead?.floor?.toString() ?? '',
    preferences: lead?.preferences ?? [],

    paymentMethod: lead?.paymentMethod ?? '',
    hasApprovedOrSimulatedCredit: lead?.hasApprovedOrSimulatedCredit ?? false,
    decidesAlone: lead?.decidesAlone ?? true,
    decidesWith: lead?.decidesWith ?? '',
    consultedOtherRealtor: lead?.consultedOtherRealtor ?? false,
    temperature: lead?.temperature ?? '',
  };
}

interface LeadDrawerProps {
  companyId: string;
  funnelId: string;
  lead?: Lead;
  origins: CrmOrigin[];
  tags: CrmTag[];
  teammates: UserProfile[];
  onClose: () => void;
  onSaved: (lead: Lead) => void;
}

export function LeadDrawer({
  companyId,
  funnelId,
  lead,
  origins,
  tags,
  teammates,
  onClose,
  onSaved,
}: LeadDrawerProps) {
  const [activeTab, setActiveTab] = useState(TABS[0].id);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [dealStatus, setDealStatus] = useState<DealStatus>(
    lead?.dealStatus ?? 'aberto',
  );
  const [pendingDealStatus, setPendingDealStatus] = useState<DealStatus | null>(
    null,
  );

  const saveLead = useSaveLeadMutation(companyId);
  const deleteLead = useDeleteLeadMutation(companyId);
  const updateDealStatus = useUpdateLeadDealStatusMutation(companyId);

  const methods = useForm<FormValues>({ defaultValues: toFormValues(lead) });
  const {
    handleSubmit,
    setError,
    formState: { errors },
  } = methods;

  const tabsWithErrors = TABS.map((tab) => ({
    ...tab,
    hasError: TAB_ERROR_FIELDS[tab.id].some((field) => !!errors[field]),
  }));

  const onSubmit = (values: FormValues) => {
    if (values.priceMin > values.priceMax) {
      setError('priceMax', {
        message: 'Valor máximo deve ser maior que o mínimo',
      });
      setActiveTab('profile');
      return;
    }

    const selectedOrigin = origins.find((o) => o.originId === values.originId);
    const isReferral = selectedOrigin?.name.toLowerCase().includes('indica');

    const dto: SaveLeadDTO = {
      companyId,
      funnelId: lead?.funnelId ?? funnelId,
      leadId: lead?.leadId,
      name: values.name.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || undefined,
      originId: values.originId,
      referredBy: isReferral
        ? values.referredBy.trim() || undefined
        : undefined,
      tagIds: values.tagIds,
      assignedTo: values.assignedTo,
      notes: values.notes.trim() || undefined,

      businessType: values.businessType,
      businessTypeOther:
        values.businessType === 'outro'
          ? values.businessTypeOther.trim() || undefined
          : undefined,
      propertyType: values.propertyType || undefined,
      propertyTypeOther:
        values.propertyType === 'outro'
          ? values.propertyTypeOther.trim() || undefined
          : undefined,
      purpose: values.purpose || undefined,

      city: values.city.trim() || undefined,
      state: values.state.trim() || undefined,
      neighborhoods: values.neighborhoods
        .map((n) => n.value.trim())
        .filter(Boolean),
      acceptsNearbyNeighborhoods: values.acceptsNearbyNeighborhoods,
      priceMin: values.priceMin,
      priceMax: values.priceMax,
      propertySizeM2: values.propertySizeM2
        ? Number(values.propertySizeM2)
        : undefined,
      bedrooms: values.bedrooms ? Number(values.bedrooms) : undefined,
      suites: values.suites ? Number(values.suites) : undefined,
      parkingSpots: values.parkingSpots
        ? Number(values.parkingSpots)
        : undefined,
      floor: values.floor ? Number(values.floor) : undefined,
      preferences: values.preferences,

      paymentMethod: values.paymentMethod || undefined,
      hasApprovedOrSimulatedCredit: values.hasApprovedOrSimulatedCredit,
      decidesAlone: values.decidesAlone,
      decidesWith: !values.decidesAlone
        ? values.decidesWith.trim() || undefined
        : undefined,
      consultedOtherRealtor: values.consultedOtherRealtor,
      temperature: values.temperature || undefined,
    };

    saveLead.mutate(dto, {
      onSuccess: (saved) => {
        toast.success(lead ? 'Lead atualizado!' : 'Lead cadastrado!');
        onSaved(saved);
        onClose();
      },
    });
  };

  const handleDelete = () => {
    if (!lead) {
      return;
    }
    deleteLead.mutate(lead.leadId, {
      onSuccess: () => {
        toast.success('Lead excluído!');
        onClose();
      },
    });
  };

  const handleConfirmDealStatus = () => {
    if (!lead || !pendingDealStatus) {
      return;
    }
    updateDealStatus.mutate(
      { leadId: lead.leadId, dealStatus: pendingDealStatus },
      {
        onSuccess: () => {
          toast.success(
            `Lead marcado como ${DEAL_STATUS_LABELS[pendingDealStatus]}!`,
          );
          setDealStatus(pendingDealStatus);
          setPendingDealStatus(null);
        },
      },
    );
  };

  const onInvalid = (invalidErrors: typeof errors) => {
    const firstInvalidTab = TABS.find((tab) =>
      TAB_ERROR_FIELDS[tab.id].some((field) => !!invalidErrors[field]),
    );
    if (firstInvalidTab) {
      setActiveTab(firstInvalidTab.id);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="modal-backdrop" onClick={onClose} />
      <FormProvider {...methods}>
        <form
          onSubmit={handleSubmit(onSubmit, onInvalid)}
          className="fixed inset-y-0 right-0 flex w-full max-w-xl flex-col overflow-hidden bg-card shadow-2xl"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-6 py-4">
            <h2 className="text-[15px] font-bold text-text">
              {lead ? 'Editar lead' : 'Novo lead'}
            </h2>
            <div className="flex items-center gap-3">
              {lead && (
                <select
                  value={dealStatus}
                  onChange={(e) => {
                    const value = e.target.value as DealStatus;
                    if (value !== dealStatus) {
                      setPendingDealStatus(value);
                    }
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold outline-none ${
                    dealStatus === 'vendido'
                      ? 'border-success/30 bg-success/10 text-success'
                      : dealStatus === 'perdido'
                        ? 'border-danger/30 bg-danger/10 text-danger'
                        : 'border-border bg-bg text-text-muted'
                  }`}
                >
                  {DEAL_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {DEAL_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={onClose}
                className="text-text-muted transition-colors hover:text-text"
              >
                <MdClose size={20} />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="shrink-0 border-b border-border px-6 py-3">
            <Tabs
              tabs={tabsWithErrors}
              active={activeTab}
              onChange={setActiveTab}
            />
          </div>

          {/* Scrollable form body — every tab stays mounted (just hidden)
              so RHF keeps validating/registering fields on tabs the user
              isn't currently looking at. */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className={activeTab === 'contact' ? '' : 'hidden'}>
              <LeadContactTab
                companyId={companyId}
                origins={origins}
                tags={tags}
                teammates={teammates}
              />
            </div>
            <div className={activeTab === 'business' ? '' : 'hidden'}>
              <LeadBusinessTab />
            </div>
            <div className={activeTab === 'profile' ? '' : 'hidden'}>
              <LeadProfileTab />
            </div>
            <div className={activeTab === 'qualification' ? '' : 'hidden'}>
              <LeadQualificationTab />
            </div>
          </div>

          {/* Fixed footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-border px-6 py-4">
            {lead ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-1.5 text-[13px] font-semibold text-danger transition-opacity hover:opacity-80"
              >
                <MdDeleteOutline size={16} />
                Excluir
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost-border"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saveLead.isPending}
                className="btn-primary"
              >
                {saveLead.isPending && <Spinner size={13} />}
                Salvar
              </button>
            </div>
          </div>
        </form>
      </FormProvider>

      {showDeleteConfirm && (
        <ConfirmDeleteModal
          title="Excluir lead"
          description={`Excluir "${lead?.name}"? Essa ação não pode ser desfeita.`}
          isDeleting={deleteLead.isPending}
          onConfirm={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}

      {lead && pendingDealStatus && (
        <LeadDealStatusModal
          leadName={lead.name}
          to={pendingDealStatus}
          isSaving={updateDealStatus.isPending}
          onConfirm={handleConfirmDealStatus}
          onCancel={() => setPendingDealStatus(null)}
        />
      )}
    </div>
  );
}
