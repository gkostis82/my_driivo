import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface SheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerClassName?: string;
  maxWidthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function SheetModal({
  open,
  onClose,
  title,
  subtitle,
  headerClassName = 'bg-petrol text-white',
  maxWidthClass = 'md:max-w-xl',
  children,
  footer,
}: SheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[94dvh] md:max-h-[88dvh] flex flex-col bg-card md:rounded-2xl rounded-t-3xl overflow-hidden shadow-2xl animate-sheet-up`}
      >
        <div className={`flex items-center justify-between px-5 py-4 safe-top shrink-0 ${headerClassName}`}>
          <div className="min-w-0 pr-3">
            <h2 className="text-lg font-semibold leading-tight truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs opacity-85 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Κλείσιμο"
            className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center hover:bg-white/15 active:bg-white/25 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-subtle bg-elevated shrink-0 safe-bottom">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
