import { MdRefresh } from 'react-icons/md';

interface RefreshButtonProps {
  onRefresh: () => void;
  isRefreshing?: boolean;
  className?: string;
  label?: string;
}

export function RefreshButton({
  onRefresh,
  isRefreshing = false,
  className = '',
  label = 'Atualizar',
}: RefreshButtonProps) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={isRefreshing}
      aria-label={label}
      title={label}
      className={`btn-icon ${className}`}
    >
      <MdRefresh size={16} className={isRefreshing ? 'animate-spin' : ''} />
    </button>
  );
}
