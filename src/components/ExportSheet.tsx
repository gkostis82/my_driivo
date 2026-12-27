import { FileJson, FileSpreadsheet } from 'lucide-react';
import type { CatalogItem, FuelLog, Vehicle } from '../types/models';
import { exportBackupJson, exportFuelLogsCsv } from '../lib/exportData';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface ExportSheetProps {
  logs: FuelLog[];
  vehicles: Vehicle[];
  catalogs: CatalogItem[];
}

export function ExportSheet({ logs, vehicles, catalogs }: ExportSheetProps) {
  const { exportSheetOpen, setExportSheetOpen, showToast } = useAppStore();

  const handleJson = async () => {
    await exportBackupJson();
    setExportSheetOpen(false);
    showToast('Έγινε εξαγωγή πλήρους backup (JSON).');
  };

  const handleCsv = () => {
    exportFuelLogsCsv(logs, vehicles, catalogs);
    setExportSheetOpen(false);
    showToast('Έγινε εξαγωγή ανεφοδιασμών (CSV).');
  };

  return (
    <SheetModal
      open={exportSheetOpen}
      onClose={() => setExportSheetOpen(false)}
      title="Εξαγωγή δεδομένων"
      subtitle="Κατεβάστε τοπικό αντίγραφο ασφαλείας"
      maxWidthClass="md:max-w-md"
    >
      <div className="space-y-3">
        <button
          type="button"
          onClick={handleJson}
          className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-subtle bg-elevated hover:border-strong text-left transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-petrol text-white flex items-center justify-center shrink-0">
            <FileJson className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-primary">Πλήρες Backup (JSON)</div>
            <div className="text-xs text-muted mt-0.5">
              Όλα τα οχήματα, ανεφοδιασμοί, υπενθυμίσεις & κατάλογοι
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleCsv}
          className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-subtle bg-elevated hover:border-strong text-left transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-[#2E7D32] text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-primary">Ανεφοδιασμοί (CSV)</div>
            <div className="text-xs text-muted mt-0.5">
              Συμβατό με Excel & Google Sheets (UTF-8, διαχωριστικό «;»)
            </div>
          </div>
        </button>

        <p className="text-[11px] text-muted pt-1">
          Η εισαγωγή (Import JSON & Drivvo CSV wizard) περιλαμβάνεται στη Φάση 3.
        </p>
      </div>
    </SheetModal>
  );
}
