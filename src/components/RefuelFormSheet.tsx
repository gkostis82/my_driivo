import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  Calendar,
  CreditCard,
  FileText,
  Fuel,
  Gauge,
  MapPin,
  Trash2,
  User,
} from 'lucide-react';
import type { CatalogItem, FuelLog, Vehicle } from '../types/models';
import {
  calculateFuelTriad,
  type FuelCalcField,
  type FuelTriadState,
} from '../lib/fuelMath';
import {
  formatKm,
  parseLocaleDecimal,
  toLocalDateTimeInput,
} from '../lib/format';
import { deleteFuelLog, saveFuelLog } from '../db/operations';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface RefuelFormSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  catalogs: CatalogItem[];
  autoSyncEnabled: boolean;
}

export function RefuelFormSheet({
  vehicles,
  activeVehicle,
  fuelLogs,
  catalogs,
  autoSyncEnabled,
}: RefuelFormSheetProps) {
  const { refuelSheetOpen, editingFuelLog, closeRefuelSheet, showToast, setIsSyncing } =
    useAppStore();

  const fuelTypes = useMemo(() => {
    const active = catalogs
      .filter((c) => c.kind === 'fuel_type' && c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (editingFuelLog?.fuelTypeId && !active.some((c) => c.id === editingFuelLog.fuelTypeId)) {
      const legacy = catalogs.find((c) => c.id === editingFuelLog.fuelTypeId);
      if (legacy) return [...active, legacy];
    }
    return active;
  }, [catalogs, editingFuelLog]);
  const stations = useMemo(() => {
    const active = catalogs
      .filter((c) => c.kind === 'station' && c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (editingFuelLog?.stationId && !active.some((c) => c.id === editingFuelLog.stationId)) {
      const legacy = catalogs.find((c) => c.id === editingFuelLog.stationId);
      if (legacy) return [...active, legacy];
    }
    return active;
  }, [catalogs, editingFuelLog]);
  const paymentMethods = useMemo(() => {
    const active = catalogs
      .filter((c) => c.kind === 'payment_method' && c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (
      editingFuelLog?.paymentMethodId &&
      !active.some((c) => c.id === editingFuelLog.paymentMethodId)
    ) {
      const legacy = catalogs.find((c) => c.id === editingFuelLog.paymentMethodId);
      if (legacy) return [...active, legacy];
    }
    return active;
  }, [catalogs, editingFuelLog]);

  const [vehicleId, setVehicleId] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [odometerKm, setOdometerKm] = useState('');
  const [fuelTypeId, setFuelTypeId] = useState('');
  const [triad, setTriad] = useState<FuelTriadState>({
    pricePerLiter: '',
    totalCost: '',
    liters: '',
  });
  const [recentOrder, setRecentOrder] = useState<FuelCalcField[]>([]);
  const [autoField, setAutoField] = useState<FuelCalcField | null>(null);
  const [isFullTank, setIsFullTank] = useState(true);
  const [stationId, setStationId] = useState('');
  const [driver, setDriver] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!refuelSheetOpen) return;
    setErrorMsg(null);

    if (editingFuelLog) {
      setVehicleId(editingFuelLog.vehicleId);
      setDateTime(toLocalDateTimeInput(editingFuelLog.dateTime));
      setOdometerKm(String(editingFuelLog.odometerKm));
      setFuelTypeId(editingFuelLog.fuelTypeId);
      setTriad({
        pricePerLiter: String(editingFuelLog.pricePerLiter),
        totalCost: String(editingFuelLog.totalCost),
        liters: String(editingFuelLog.liters),
      });
      setRecentOrder(['pricePerLiter', 'totalCost']);
      setAutoField(null);
      setIsFullTank(editingFuelLog.isFullTank);
      setStationId(editingFuelLog.stationId ?? '');
      setDriver(editingFuelLog.driver ?? '');
      setPaymentMethodId(editingFuelLog.paymentMethodId ?? '');
      setNotes(editingFuelLog.notes ?? '');
    } else {
      const targetVehicleId = activeVehicle?.id ?? vehicles[0]?.id ?? '';
      const lastForVehicle = fuelLogs
        .filter((l) => l.vehicleId === targetVehicleId && !l.deletedAt)
        .sort((a, b) => b.dateTime.localeCompare(a.dateTime))[0];

      const targetVehicleObj = vehicles.find((v) => v.id === targetVehicleId);
      const preferredFuel =
        lastForVehicle?.fuelTypeId ??
        targetVehicleObj?.fuelTypeIds.find((fid) => fuelTypes.some((ft) => ft.id === fid)) ??
        fuelTypes[0]?.id ??
        '';
      setVehicleId(targetVehicleId);
      setDateTime(toLocalDateTimeInput());
      setOdometerKm('');
      setFuelTypeId(preferredFuel);
      setTriad({
        pricePerLiter: lastForVehicle ? String(lastForVehicle.pricePerLiter) : '',
        totalCost: '',
        liters: '',
      });
      setRecentOrder(lastForVehicle ? ['pricePerLiter'] : []);
      setAutoField(null);
      setIsFullTank(true);
      setStationId(lastForVehicle?.stationId ?? '');
      setDriver(lastForVehicle?.driver ?? '');
      setPaymentMethodId(lastForVehicle?.paymentMethodId ?? paymentMethods[0]?.id ?? '');
      setNotes('');
    }
  }, [refuelSheetOpen, editingFuelLog, activeVehicle, vehicles, fuelLogs, fuelTypes, paymentMethods]);

  const lastOdometer = useMemo(() => {
    const logsForVeh = fuelLogs.filter(
      (l) => l.vehicleId === vehicleId && !l.deletedAt && l.id !== editingFuelLog?.id
    );
    const maxLog = logsForVeh.reduce((max, l) => Math.max(max, l.odometerKm), 0);
    const veh = vehicles.find((v) => v.id === vehicleId);
    return Math.max(maxLog, veh?.initialOdometerKm ?? 0);
  }, [fuelLogs, vehicles, vehicleId, editingFuelLog]);

  const parsedOdo = parseLocaleDecimal(odometerKm);
  const odoWarning =
    parsedOdo !== null && lastOdometer > 0 && parsedOdo < lastOdometer
      ? `Ο χιλιομετρητής είναι μικρότερος από τον τελευταίο (${formatKm(lastOdometer)}). Συνεχίστε μόνο αν είναι αναδρομική καταχώρηση.`
      : null;

  const handleTriadChange = (field: FuelCalcField, value: string) => {
    // Allow digits, dot, comma
    const sanitized = value.replace(/[^0-9.,]/g, '');
    const res = calculateFuelTriad(triad, recentOrder, field, sanitized);
    setTriad(res.values);
    setRecentOrder(res.recentOrder);
    setAutoField(res.autoCalculatedField);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!vehicleId) {
      setErrorMsg('Επιλέξτε όχημα.');
      return;
    }
    const odo = parseLocaleDecimal(odometerKm);
    if (odo === null || odo <= 0) {
      setErrorMsg('Εισαγάγετε έγκυρο χιλιομετρητή (km).');
      return;
    }
    const p = parseLocaleDecimal(triad.pricePerLiter);
    const c = parseLocaleDecimal(triad.totalCost);
    const l = parseLocaleDecimal(triad.liters);
    if (!p || !c || !l || p <= 0 || c <= 0 || l <= 0) {
      setErrorMsg('Συμπληρώστε τουλάχιστον 2 από τα πεδία Τιμή/L, Συνολικό κόστος ή Λίτρα.');
      return;
    }

    const dt = dateTime ? new Date(dateTime).toISOString() : new Date().toISOString();

    setSaving(true);
    try {
      await saveFuelLog({
        id: editingFuelLog?.id,
        vehicleId,
        dateTime: dt,
        odometerKm: odo,
        fuelTypeId: fuelTypeId || fuelTypes[0]?.id || 'fuel_unleaded_95',
        pricePerLiter: p,
        totalCost: c,
        liters: l,
        isFullTank,
        stationId: stationId || undefined,
        driver: driver || undefined,
        paymentMethodId: paymentMethodId || undefined,
        notes: notes || undefined,
      });

      showToast(
        editingFuelLog ? 'Ο ανεφοδιασμός ενημερώθηκε.' : 'Ο ανεφοδιασμός αποθηκεύτηκε.'
      );
      closeRefuelSheet();

      if (autoSyncEnabled && navigator.onLine) {
        setIsSyncing(true);
        runSyncNow().finally(() => setIsSyncing(false));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Σφάλμα αποθήκευσης.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingFuelLog) return;
    if (!window.confirm('Να διαγραφεί αυτός ο ανεφοδιασμός;')) return;
    await deleteFuelLog(editingFuelLog.id);
    showToast('Ο ανεφοδιασμός διαγράφηκε.', 'info');
    closeRefuelSheet();
    if (autoSyncEnabled && navigator.onLine) {
      setIsSyncing(true);
      runSyncNow().finally(() => setIsSyncing(false));
    }
  };

  const renderTriadBadge = (field: FuelCalcField) =>
    autoField === field ? (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F57C00]/20 text-[#d96c00] dark:text-[#ffb74d]">
        <Calculator className="w-2.5 h-2.5" />
        αυτ.
      </span>
    ) : null;

  return (
    <SheetModal
      open={refuelSheetOpen}
      onClose={closeRefuelSheet}
      title={editingFuelLog ? 'Επεξεργασία ανεφοδιασμού' : 'Νέος ανεφοδιασμός'}
      subtitle="Συμπληρώστε οποιαδήποτε 2 από τα: Τιμή/L, Κόστος, Λίτρα"
      headerClassName="bg-[#F57C00] text-white"
      footer={
        <div className="flex items-center gap-2.5">
          {editingFuelLog && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Διαγραφή ανεφοδιασμού"
              className="w-11 h-11 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/20 shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={closeRefuelSheet}
            className="px-4 py-3 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="submit"
            form="refuel-form"
            disabled={saving}
            className="flex-1 py-3 rounded-xl bg-[#F57C00] hover:bg-[#e67000] active:scale-[0.99] text-white font-bold text-sm shadow-sm disabled:opacity-60 transition-all"
          >
            {saving ? 'Αποθήκευση...' : editingFuelLog ? 'Ενημέρωση' : 'Αποθήκευση'}
          </button>
        </div>
      }
    >
      <form id="refuel-form" onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Vehicle & Date/Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">Όχημα</label>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.brand} {v.model})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
              <Calendar className="w-3.5 h-3.5" />
              Ημερομηνία & Ώρα
            </label>
            <input
              type="datetime-local"
              required
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
            />
          </div>
        </div>

        {/* Odometer + Fuel Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="flex items-center gap-1 text-xs font-semibold text-secondary">
                <Gauge className="w-3.5 h-3.5" />
                Χιλιομετρητής (km)
              </label>
              {lastOdometer > 0 && (
                <span className="text-[11px] text-muted">
                  Τελευταίος: <strong className="text-secondary">{formatKm(lastOdometer)}</strong>
                </span>
              )}
            </div>
            <input
              type="text"
              inputMode="numeric"
              required
              value={odometerKm}
              onChange={(e) => setOdometerKm(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={lastOdometer > 0 ? String(lastOdometer + 450) : 'π.χ. 45500'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-[#F57C00]"
            />
            {odoWarning && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1 leading-snug">
                {odoWarning}
              </p>
            )}
          </div>

          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
              <Fuel className="w-3.5 h-3.5" />
              Τύπος καυσίμου
            </label>
            <select
              value={fuelTypeId}
              onChange={(e) => setFuelTypeId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
            >
              {fuelTypes.map((ft) => (
                <option key={ft.id} value={ft.id}>
                  {ft.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Auto-calc Triad: Price/L - Total Cost - Liters */}
        <div className="p-3.5 rounded-2xl bg-[#F57C00]/[0.06] border border-[#F57C00]/25 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#d96c00] dark:text-[#ffb74d]">
            <Calculator className="w-3.5 h-3.5" />
            <span>Αυτόματος υπολογισμός 3ου πεδίου</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1 min-h-[18px]">
                <label className="text-[11px] font-semibold text-secondary truncate">
                  Τιμή/L (€)
                </label>
                {renderTriadBadge('pricePerLiter')}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={triad.pricePerLiter}
                onChange={(e) => handleTriadChange('pricePerLiter', e.target.value)}
                placeholder="1,789"
                className={`w-full px-2.5 py-2.5 rounded-xl border bg-card text-primary text-sm font-bold text-center outline-none transition-colors ${
                  autoField === 'pricePerLiter'
                    ? 'border-[#F57C00] ring-1 ring-[#F57C00]/30'
                    : 'border-subtle focus:border-[#F57C00]'
                }`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1 min-h-[18px]">
                <label className="text-[11px] font-semibold text-secondary truncate">
                  Κόστος (€)
                </label>
                {renderTriadBadge('totalCost')}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={triad.totalCost}
                onChange={(e) => handleTriadChange('totalCost', e.target.value)}
                placeholder="50,00"
                className={`w-full px-2.5 py-2.5 rounded-xl border bg-card text-primary text-sm font-bold text-center outline-none transition-colors ${
                  autoField === 'totalCost'
                    ? 'border-[#F57C00] ring-1 ring-[#F57C00]/30'
                    : 'border-subtle focus:border-[#F57C00]'
                }`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1 min-h-[18px]">
                <label className="text-[11px] font-semibold text-secondary truncate">
                  Λίτρα (L)
                </label>
                {renderTriadBadge('liters')}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={triad.liters}
                onChange={(e) => handleTriadChange('liters', e.target.value)}
                placeholder="27,95"
                className={`w-full px-2.5 py-2.5 rounded-xl border bg-card text-primary text-sm font-bold text-center outline-none transition-colors ${
                  autoField === 'liters'
                    ? 'border-[#F57C00] ring-1 ring-[#F57C00]/30'
                    : 'border-subtle focus:border-[#F57C00]'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Full tank switch */}
        <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-subtle bg-elevated cursor-pointer">
          <div>
            <div className="text-sm font-semibold text-primary">Γεμίσατε τη δεξαμενή;</div>
            <div className="text-xs text-muted mt-0.5">
              Απαραίτητο για ακριβή υπολογισμό κατανάλωσης (L/100km)
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isFullTank}
            onClick={() => setIsFullTank((prev) => !prev)}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              isFullTank ? 'bg-[#006978]' : 'bg-slate-400/50 dark:bg-slate-600'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                isFullTank ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>

        {/* Station & Payment */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
              <MapPin className="w-3.5 h-3.5" />
              Βενζινάδικο
            </label>
            <select
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
            >
              <option value="">— Προαιρετικό —</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
              <CreditCard className="w-3.5 h-3.5" />
              Μέθοδος πληρωμής
            </label>
            <select
              value={paymentMethodId}
              onChange={(e) => setPaymentMethodId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
            >
              <option value="">— Προαιρετικό —</option>
              {paymentMethods.map((pm) => (
                <option key={pm.id} value={pm.id}>
                  {pm.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Driver */}
        <div>
          <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
            <User className="w-3.5 h-3.5" />
            Οδηγός
          </label>
          <input
            type="text"
            value={driver}
            onChange={(e) => setDriver(e.target.value)}
            placeholder="π.χ. Κώστας"
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00]"
          />
        </div>

        {/* Notes */}
        <div>
          <label className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1">
            <FileText className="w-3.5 h-3.5" />
            Σημειώσεις
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="π.χ. ταξίδι, αέρας ελαστικών, απόδειξη..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#F57C00] resize-none"
          />
        </div>
      </form>
    </SheetModal>
  );
}
