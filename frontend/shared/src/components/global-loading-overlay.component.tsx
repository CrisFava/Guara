import { useIsFetching } from '@tanstack/react-query';
import { FaSpinner } from 'react-icons/fa';

// Cobre a rota inteira sempre que algum dado estiver sendo baixado — do
// perfil do usuário (queries que rodam no root) aos dados específicos da
// página atual — já que tudo isso passa por queries do React Query.
export function GlobalLoadingOverlay() {
  const isFetching = useIsFetching();

  if (!isFetching) {return null;}

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-bg/40 backdrop-blur-[1px]"
    >
      <FaSpinner size={32} className="animate-spin text-primary" />
    </div>
  );
}
