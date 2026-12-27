import { FileJson, FileSpreadsheet, ListChecks } from 'lucide-react';
import type { CatalogItem, FuelLog, GenericEntry, Vehicle } from '../types/models';
import { exportBackupJson, exportEntriesCsv, exportFuelLogsCsv } from '../lib/exportData';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface ExportSheetProps {
  logs: FuelLog[];
  entries: GenericEntry[];
  vehicles: Vehicle[];
  catalogs: CatalogItem[];
}

export function ExportSheet({ logs, entries, vehicles, catalogs }: ExportSheetProps) {
  const { exportSheetOpen, setExportSheetOpen, showToast } = useAppStore();

  const handleJson = async () => {
    await exportBackupJson();
    setExportSheetOpen(false);
    showToast('Έγινε εξαγωγή πλήρους backup (JSON).');
  };

  const handleFuelCsv = () => {
    exportFuelLogsCsv(logs, vehicles, catalogs);
    setExportSheetOpen(false);
    showToast('Έγινε εξαγωγή ανεφοδιασμών (CSV).');
  };

  const handleEntriesCsv = () => {
    exportEntriesCsv(entries, vehicles, catalogs);
    setExportSheetOpen(false);
    showToast('Έγινε εξαγωγή δαπανών, επισκευών, εσόδων & διαδρομών (CSV).');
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
              Όλα τα οχήματα, ανεφοδιασμοί, δαπάνες, επισκευές, έσοδα, διαδρομές & κατάλογοι
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleFuelCsv}
          className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-subtle bg-elevated hover:border-strong text-left transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-[#F57C00] text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-primary">Ανεφοδιασμοί (CSV)</div>
            <div className="text-xs text-muted mt-0.5">
              Συμβατό με Excel & Google Sheets (UTF-8, διαχωριστικό «;»)
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleEntriesCsv}
          className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-subtle bg-elevated hover:border-strong text-left transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-[#2E7D32] text-white flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-primary">
              Λοιπές καταχωρήσεις (CSV)
            </div>
            <div className="text-xs text-muted mt-0.5">
              Δαπάνες, επισκευές, έσοδα, διαδρομές & χιλιομετρητής
            </div>
          </div>
        </button>
      </div>
    </SheetModal>
  );
}
