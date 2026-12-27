import { useRef, useEffect } from 'react';
import {
  ChevronDown,
  Cloud,
  CloudOff,
  Download,
  Gauge,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { Vehicle } from '../types/models';
import { formatKm } from '../lib/format';
import { useAppStore } from '../store/useAppStore';

interface TopBarProps {
  activeVehicle: Vehicle | null;
  pendingSyncCount: number;
  syncConfigured: boolean;
  onSyncClick: () => void;
  showSearchButton?: boolean;
}

export function TopBar({
  activeVehicle,
  pendingSyncCount,
  syncConfigured,
  onSyncClick,
  showSearchButton = true,
}: TopBarProps) {
  const {
    searchOpen,
    searchQuery,
    setSearchOpen,
    setSearchQuery,
    setVehiclePickerOpen,
    setExportSheetOpen,
    isOnline,
    isSyncing,
  } = useAppStore();

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchRef.current?.focus(), 60);
    }
  }, [searchOpen]);

  return (
    <header className="sticky top-0 z-30 bg-petrol text-white shadow-md safe-top">
      <div className="max-w-5xl mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
        {!searchOpen ? (
          <>
            {/* Vehicle Selector */}
            <button
              type="button"
              onClick={() => setVehiclePickerOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1.5 px-2 -ml-1 rounded-xl hover:bg-white/10 active:bg-white/20 transition-colors"
              aria-label="Επιλογή οχήματος"
            >
              <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <Gauge className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[15px] leading-tight truncate">
                    {activeVehicle ? activeVehicle.name : 'Επιλογή οχήματος'}
                  </span>
                  <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
                </div>
                <div className="text-xs text-white/80 truncate leading-snug mt-0.5">
                  {activeVehicle ? (
                    <>
                      <span>
                        {activeVehicle.brand} {activeVehicle.model}
                      </span>
                      <span className="mx-1.5 opacity-60">•</span>
                      <span className="font-medium text-white/95">
                        {formatKm(activeVehicle.currentOdometerKm)}
                      </span>
                    </>
                  ) : (
                    'Πατήστε για ρύθμιση οχήματος'
                  )}
                </div>
              </div>
            </button>

            {/* Right Actions */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onSyncClick}
                aria-label="Κατάσταση συγχρονισμού"
                title={
                  !isOnline
                    ? 'Εκτός σύνδεσης (offline)'
                    : syncConfigured
                      ? `Συγχρονισμός (${pendingSyncCount} εκκρεμή)`
                      : 'Ρύθμιση Google Sheets συγχρονισμού'
                }
                className="relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/12 active:bg-white/20 transition-colors"
              >
                {isSyncing ? (
                  <RefreshCw className="w-[19px] h-[19px] animate-spin" />
                ) : !isOnline ? (
                  <CloudOff className="w-[19px] h-[19px] text-amber-200" />
                ) : (
                  <Cloud className={`w-[19px] h-[19px] ${syncConfigured ? 'text-white' : 'text-white/70'}`} />
                )}
                {pendingSyncCount > 0 && syncConfigured && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#1A232B] text-[10px] font-bold flex items-center justify-center leading-none">
                    {pendingSyncCount > 9 ? '9+' : pendingSyncCount}
                  </span>
                )}
              </button>

              {showSearchButton && (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Αναζήτηση"
                  className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/12 active:bg-white/20 transition-colors"
                >
                  <Search className="w-[19px] h-[19px]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setExportSheetOpen(true)}
                aria-label="Εξαγωγή δεδομένων"
                className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/12 active:bg-white/20 transition-colors"
              >
                <Download className="w-[19px] h-[19px]" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 w-full">
            <Search className="w-5 h-5 opacity-80 shrink-0" />
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Αναζήτηση καυσίμου, δαπάνης, συνεργείου, διαδρομής..."
              className="flex-1 bg-white/15 placeholder:text-white/65 text-white rounded-xl px-3.5 py-2 text-sm outline-none focus:bg-white/22 transition-colors"
            />
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Κλείσιμο αναζήτησης"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
