import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function Toast() {
  const { toast, clearToast } = useAppStore();
  if (!toast) return null;

  const toneClass =
    toast.tone === 'error'
      ? 'bg-red-600 text-white'
      : toast.tone === 'info'
        ? 'bg-[#1A232B] dark:bg-[#23323d] text-white'
        : 'bg-[#006978] text-white';

  const Icon =
    toast.tone === 'error' ? AlertCircle : toast.tone === 'info' ? Info : CheckCircle2;

  return (
    <div className="fixed bottom-24 lg:bottom-6 inset-x-4 lg:left-28 lg:right-auto z-[60] flex justify-center lg:justify-start pointer-events-none">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto max-w-md flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl text-sm font-medium animate-pop-in ${toneClass}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={clearToast}
          aria-label="Κλείσιμο ειδοποίησης"
          className="ml-1 opacity-75 hover:opacity-100 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
