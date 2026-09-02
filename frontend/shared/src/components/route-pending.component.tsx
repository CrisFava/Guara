import { FaSpinner } from 'react-icons/fa';

/** `defaultPendingComponent` do router — spinner inline (não tela cheia), preenche o vazio deixado por restringir o GlobalLoadingOverlay a dashboard/perfil. */
export function RoutePending() {
  return (
    <div className="flex items-center justify-center py-16">
      <FaSpinner size={24} className="animate-spin text-primary" />
    </div>
  );
}
