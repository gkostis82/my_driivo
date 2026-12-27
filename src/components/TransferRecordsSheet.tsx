import { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, ArrowRightLeft } from 'lucide-react';
import type { FuelLog, GenericEntry, Reminder, Vehicle } from '../types/models';
import { transferVehicleRecords } from '../db/operations';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface TransferRecordsSheetProps {
  open: boolean;
  onClose: () => void;
  initialFromVehicleId: string | null;
  vehicles: Vehicle[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
  autoSyncEnabled: boolean;
}

export function TransferRecordsSheet({
  open,
  onClose,
  initialFromVehicleId,
  vehicles,
  fuelLogs,
  entries,
  reminders,
  autoSyncEnabled,
}: TransferRecordsSheetProps) {
  const baseId = useId();
  const { showToast, setIsSyncing } = useAppStore();

  const nonDeletedVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt),
    [vehicles]
  );

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const src = initialFromVehicleId || nonDeletedVehicles[0]?.id || '';
    const dst = nonDeletedVehicles.find((v) => v.id !== src && !v.isArchived)?.id
      ?? nonDeletedVehicles.find((v) => v.id !== src)?.id
      ?? '';
    setFromId(src);
    setToId(dst);
    setMoving(false);
  }, [open, initialFromVehicleId, nonDeletedVehicles]);

  const counts = useMemo(() => {
    if (!fromId) return { fuel: 0, entries: 0, reminders: 0, total: 0 };
    const fuel = fuelLogs.filter((l) => !l.deletedAt && l.vehicleId === fromId).length;
    const ent = entries.filter((e) => !e.deletedAt && e.vehicleId === fromId).length;
    const rem = reminders.filter((r) => !r.deletedAt && r.vehicleId === fromId).length;
    return { fuel, entries: ent, reminders: rem, total: fuel + ent + rem };
  }, [fromId, fuelLogs, entries, reminders]);

  const canTransfer =
    Boolean(fromId) && Boolean(toId) && fromId !== toId && counts.total > 0 && !moving;

  const handleTransfer = async () => {
    if (!canTransfer) return;
    setMoving(true);
    try {
      const res = await transferVehicleRecords(fromId, toId);
      const totalMoved = res.fuelLogs + res.entries + res.reminders;
      const targetVeh = nonDeletedVehicles.find((v) => v.id === toId);
      showToast(
        `Μεταφέρθηκαν ${totalMoved} εγγραφές στο όχημα «${targetVeh?.name ?? ''}».`
      );
      onClose();
      if (autoSyncEnabled && navigator.onLine) {
        setIsSyncing(true);
        runSyncNow().finally(() => setIsSyncing(false));
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Σφάλμα κατά τη μεταφορά εγγραφών.',
        'error'
      );
      setMoving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="Μεταφορά εγγραφών"
      subtitle="Μετακίνηση ιστορικού & υπενθυμίσεων από ένα όχημα σε άλλο"
      maxWidthClass="md:max-w-md"
      footer={
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="button"
            disabled={!canTransfer}
            onClick={handleTransfer}
            className="flex-1 py-2.5 rounded-xl bg-petrol hover:brightness-110 text-white font-bold text-sm disabled:opacity-50 transition-all inline-flex items-center justify-center gap-2"
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>
              {moving ? 'Μεταφορά...' : `Μεταφορά ${counts.total} εγγραφών`}
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {nonDeletedVehicles.length < 2 ? (
          <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Χρειάζονται τουλάχιστον 2 οχήματα για να μεταφέρετε εγγραφές.
            </span>
          </div>
        ) : (
          <>
            <div>
              <label
                htmlFor={`${baseId}-from`}
                className="block text-xs font-semibold text-secondary mb-1"
              >
                Από όχημα (προέλευση)
              </label>
              <select
                id={`${baseId}-from`}
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
              >
                {nonDeletedVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.isArchived ? '(Αρχειοθετημένο)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-to`}
                className="block text-xs font-semibold text-secondary mb-1"
              >
                Προς όχημα (προορισμός)
              </label>
              <select
                id={`${baseId}-to`}
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
              >
                {nonDeletedVehicles.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.id === fromId}>
                    {v.name} {v.isArchived ? '(Αρχειοθετημένο)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-2xl bg-elevated border border-subtle space-y-2 text-xs">
              <div className="font-bold text-primary">Θα μεταφερθούν:</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-card border border-subtle">
                  <div className="text-base font-bold text-[#F57C00]">{counts.fuel}</div>
                  <div className="text-[11px] text-muted">Ανεφοδιασμοί</div>
                </div>
                <div className="p-2 rounded-xl bg-card border border-subtle">
                  <div className="text-base font-bold text-[#006978] dark:text-[#4dd0e1]">
                    {counts.entries}
                  </div>
                  <div className="text-[11px] text-muted">Καταχωρήσεις</div>
                </div>
                <div className="p-2 rounded-xl bg-card border border-subtle">
                  <div className="text-base font-bold text-[#8E24AA] dark:text-[#ce93d8]">
                    {counts.reminders}
                  </div>
                  <div className="text-[11px] text-muted">Υπενθυμίσεις</div>
                </div>
              </div>
              <p className="text-[11px] text-muted pt-1">
                Οι χιλιομετρητές και των δύο οχημάτων θα επανυπολογιστούν αυτόματα και οι
                αλλαγές θα συγχρονιστούν με το Google Sheets.
              </p>
            </div>
          </>
        )}
      </div>
    </SheetModal>
  );
}
