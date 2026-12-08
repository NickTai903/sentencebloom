import { Trash2 } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';

interface GlassDeleteButtonProps {
  'aria-label': string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}

export function GlassDeleteButton({ className = '', ...props }: GlassDeleteButtonProps) {
  return (
    <GlassButton {...props} type="button" size="lg" material="tinted"
      icon={<Trash2 />} className={`w-12 shrink-0 !px-0 bg-rose-600 text-white ${className}`} />
  );
}
