import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CreditCard,
  Euro,
  FileText,
  Gauge,
  MapPin,
  Navigation,
  Tag,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import type { CatalogItem, FuelLog, GenericEntry, Vehicle } from '../types/models';
import {
  ENTRY_VISUAL_META,
  TRIP_PURPOSES,
  type ActiveEntryFormType,
} from '../lib/entryMeta';
import {
  formatKm,
  formatNumber,
  parseLocaleDecimal,
  toLocalDateTimeInput,
} from '../lib/format';
import { deleteGenericEntry, saveGenericEntry } from '../db/operations';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface EntryFormSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  catalogs: CatalogItem[];
  autoSyncEnabled: boolean;
}

const SUBTITLES: Record<ActiveEntryFormType, string> = {
  expense: 'Διόδια, πάρκινγκ, ασφάλεια, τέλη & λοιπές δαπάνες',
  service: 'Σέρβις, συνεργείο, ανταλλακτικά & επισκευές',
  income: 'Επιστροφές, αποζημιώσεις, δρομολόγια & έσοδα',
  trip: 'Καταγραφή διαδρομής με αυτόματο υπολογισμό απόστασης',
  odometer: 'Γρήγορη ενημέρωση τρέχοντος χιλιομετρητή οχήματος',
};

const EDIT_TITLES: Record<ActiveEntryFormType, string> = {
  expense: 'Επεξεργασία δαπάνης',
  service: 'Επεξεργασία επισκευής',
  income: 'Επεξεργασία εσόδου',
  trip: 'Επεξεργασία διαδρομής',
  odometer: 'Επεξεργασία χιλιομετρητή',
};

const NEW_TITLES: Record<ActiveEntryFormType, string> = {
  expense: 'Νέα δαπάνη',
  service: 'Νέα επισκευή / σέρβις',
  income: 'Νέο έσοδο',
  trip: 'Νέα διαδρομή',
  odometer: 'Καταγραφή χιλιομετρητή',
};

export function EntryFormSheet({
  vehicles,
  activeVehicle,
  fuelLogs,
  entries,
  catalogs,
  autoSyncEnabled,
}: EntryFormSheetProps) {
  const { entrySheetType, editingEntry, closeEntrySheet, showToast, setIsSyncing } =
    useAppStore();
  const baseId = useId();
  const open = entrySheetType !== null;
  const activeType: ActiveEntryFormType = entrySheetType ?? 'expense';
  const meta = ENTRY_VISUAL_META[activeType];

  const withLegacySelected = (kind: CatalogItem['kind'], selectedId?: string) => {
    const active = catalogs
      .filter((c) => c.kind === kind && c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (selectedId && !active.some((c) => c.id === selectedId)) {
      const legacy = catalogs.find((c) => c.id === selectedId);
      if (legacy) return [...active, legacy];
    }
    return active;
  };

  const expenseCategories = useMemo(
    () => withLegacySelected('expense_type', editingEntry?.categoryId),
    [catalogs, editingEntry]
  );
  const serviceCategories = useMemo(
    () => withLegacySelected('service_type', editingEntry?.categoryId),
    [catalogs, editingEntry]
  );
  const incomeCategories = useMemo(
    () => withLegacySelected('income_type', editingEntry?.categoryId),
    [catalogs, editingEntry]
  );
  const workshops = useMemo(
    () => withLegacySelected('workshop', editingEntry?.vendorId),
    [catalogs, editingEntry]
  );
  const paymentMethods = useMemo(
    () => withLegacySelected('payment_method', editingEntry?.paymentMethodId),
    [catalogs, editingEntry]
  );

  const [vehicleId, setVehicleId] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [odometerKm, setOdometerKm] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [driver, setDriver] = useState('');
  const [notes, setNotes] = useState('');

  // Type-specific metadata fields
  const [place, setPlace] = useState('');
  const [workshopName, setWorkshopName] = useState('');
  const [parts, setParts] = useState('');
  const [source, setSource] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startOdo, setStartOdo] = useState('');
  const [endOdo, setEndOdo] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [purpose, setPurpose] = useState('personal');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const lastOdometer = useMemo(() => {
    const targetVeh = vehicleId || activeVehicle?.id || vehicles[0]?.id || '';
    const maxFuel = fuelLogs
      .filter((l) => l.vehicleId === targetVeh && !l.deletedAt)
      .reduce((m, l) => Math.max(m, l.odometerKm), 0);
    const maxEntry = entries
      .filter(
        (e) =>
          e.vehicleId === targetVeh &&
          !e.deletedAt &&
          e.id !== editingEntry?.id &&
          typeof e.odometerKm === 'number'
      )
      .reduce((m, e) => Math.max(m, e.odometerKm ?? 0), 0);
    const veh = vehicles.find((v) => v.id === targetVeh);
    return Math.max(maxFuel, maxEntry, veh?.initialOdometerKm ?? 0);
  }, [vehicleId, activeVehicle, vehicles, fuelLogs, entries, editingEntry]);

  useEffect(() => {
    if (!open || !entrySheetType) return;
    setErrorMsg(null);

    if (editingEntry) {
      const md = editingEntry.metadata ?? {};
      setVehicleId(editingEntry.vehicleId);
      setDateTime(toLocalDateTimeInput(editingEntry.dateTime));
      setOdometerKm(editingEntry.odometerKm ? String(editingEntry.odometerKm) : '');
      setAmount(editingEntry.amount !== undefined ? String(editingEntry.amount) : '');
      setCategoryId(editingEntry.categoryId ?? '');
      setVendorId(editingEntry.vendorId ?? '');
      setPaymentMethodId(editingEntry.paymentMethodId ?? '');
      setDriver(editingEntry.driver ?? '');
      setNotes(editingEntry.notes ?? '');

      setPlace(typeof md.place === 'string' ? md.place : '');
      setWorkshopName(typeof md.workshopName === 'string' ? md.workshopName : '');
      setParts(typeof md.parts === 'string' ? md.parts : '');
      setSource(typeof md.source === 'string' ? md.source : '');
      setOrigin(typeof md.origin === 'string' ? md.origin : '');
      setDestination(typeof md.destination === 'string' ? md.destination : '');
      setStartOdo(typeof md.startOdometerKm === 'number' ? String(md.startOdometerKm) : '');
      setEndOdo(
        typeof md.endOdometerKm === 'number'
          ? String(md.endOdometerKm)
          : editingEntry.odometerKm
            ? String(editingEntry.odometerKm)
            : ''
      );
      setDistanceKm(typeof md.distanceKm === 'number' ? String(md.distanceKm) : '');
      setPurpose(typeof md.purpose === 'string' ? md.purpose : 'personal');
    } else {
      const targetVehicleId = activeVehicle?.id ?? vehicles[0]?.id ?? '';
      const lastFuel = fuelLogs
        .filter((l) => l.vehicleId === targetVehicleId && !l.deletedAt)
        .sort((a, b) => b.dateTime.localeCompare(a.dateTime))[0];

      const maxFuel = fuelLogs
        .filter((l) => l.vehicleId === targetVehicleId && !l.deletedAt)
        .reduce((m, l) => Math.max(m, l.odometerKm), 0);
      const maxEntry = entries
        .filter((e) => e.vehicleId === targetVehicleId && !e.deletedAt && typeof e.odometerKm === 'number')
        .reduce((m, e) => Math.max(m, e.odometerKm ?? 0), 0);
      const veh = vehicles.find((v) => v.id === targetVehicleId);
      const initialOdo = Math.max(maxFuel, maxEntry, veh?.initialOdometerKm ?? 0);

      setVehicleId(targetVehicleId);
      setDateTime(toLocalDateTimeInput());
      setOdometerKm('');
      setAmount('');
      setVendorId('');
      setPaymentMethodId(lastFuel?.paymentMethodId ?? paymentMethods[0]?.id ?? '');
      setDriver(lastFuel?.driver ?? '');
      setNotes('');

      if (entrySheetType === 'expense') {
        setCategoryId(expenseCategories[0]?.id ?? '');
      } else if (entrySheetType === 'service') {
        setCategoryId(serviceCategories[0]?.id ?? '');
      } else if (entrySheetType === 'income') {
        setCategoryId(incomeCategories[0]?.id ?? '');
      } else {
        setCategoryId('');
      }

      setPlace('');
      setWorkshopName('');
      setParts('');
      setSource('');
      setOrigin('');
      setDestination('');
      setStartOdo(entrySheetType === 'trip' && initialOdo > 0 ? String(initialOdo) : '');
      setEndOdo('');
      setDistanceKm('');
      setPurpose('personal');
    }
  }, [
    open,
    entrySheetType,
    editingEntry,
    activeVehicle,
    vehicles,
    fuelLogs,
    entries,
    expenseCategories,
    serviceCategories,
    incomeCategories,
    paymentMethods,
  ]);

  // Trip auto-calculation helpers
  const handleStartOdoChange = (raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setStartOdo(clean);
    const s = Number(clean);
    const e = Number(endOdo);
    const d = Number(distanceKm);
    if (clean && endOdo && e > s) {
      setDistanceKm(String(e - s));
    } else if (clean && distanceKm && d > 0 && !endOdo) {
      setEndOdo(String(s + d));
    }
  };

  const handleEndOdoChange = (raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setEndOdo(clean);
    const s = Number(startOdo);
    const e = Number(clean);
    if (startOdo && clean && e > s) {
      setDistanceKm(String(e - s));
    }
  };

  const handleDistanceChange = (raw: string) => {
    const clean = raw.replace(/[^0-9.,]/g, '');
    setDistanceKm(clean);
    const d = parseLocaleDecimal(clean);
    const s = Number(startOdo);
    if (d !== null && d > 0 && startOdo && s > 0) {
      setEndOdo(String(Math.round(s + d)));
    }
  };

  const parsedOdo = parseLocaleDecimal(activeType === 'trip' ? endOdo : odometerKm);
  const odoDelta =
    parsedOdo !== null && lastOdometer > 0 ? Math.round(parsedOdo - lastOdometer) : null;
  const odoWarning =
    parsedOdo !== null && lastOdometer > 0 && parsedOdo < lastOdometer
      ? `Ο χιλιομετρητής είναι μικρότερος από τον τελευταίο (${formatKm(lastOdometer)}). Συνεχίστε μόνο αν είναι αναδρομική καταχώρηση.`
      : null;

  const categoriesForType =
    activeType === 'expense'
      ? expenseCategories
      : activeType === 'service'
        ? serviceCategories
        : activeType === 'income'
          ? incomeCategories
          : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!vehicleId) {
      setErrorMsg('Επιλέξτε όχημα.');
      return;
    }

    const dt = dateTime ? new Date(dateTime).toISOString() : new Date().toISOString();
    let finalOdo: number | undefined;
    let finalAmount: number | undefined;
    const metadata: Record<string, unknown> = {};

    if (activeType === 'expense' || activeType === 'income') {
      const amt = parseLocaleDecimal(amount);
      if (amt === null || amt <= 0) {
        setErrorMsg(
          activeType === 'expense'
            ? 'Εισαγάγετε έγκυρο ποσό δαπάνης (€).'
            : 'Εισαγάγετε έγκυρο ποσό εσόδου (€).'
        );
        return;
      }
      finalAmount = amt;
      const odo = parseLocaleDecimal(odometerKm);
      if (odo !== null && odo > 0) finalOdo = odo;
      if (activeType === 'expense' && place.trim()) metadata.place = place.trim();
      if (activeType === 'income' && source.trim()) metadata.source = source.trim();
    } else if (activeType === 'service') {
      const amt = parseLocaleDecimal(amount);
      if (amt === null || amt < 0) {
        setErrorMsg('Εισαγάγετε έγκυρο κόστος επισκευής (0 για εγγύηση).');
        return;
      }
      finalAmount = amt;
      const odo = parseLocaleDecimal(odometerKm);
      if (odo !== null && odo > 0) finalOdo = odo;
      if (workshopName.trim()) metadata.workshopName = workshopName.trim();
      if (parts.trim()) metadata.parts = parts.trim();
    } else if (activeType === 'trip') {
      const sOdo = parseLocaleDecimal(startOdo);
      const eOdo = parseLocaleDecimal(endOdo);
      let dist = parseLocaleDecimal(distanceKm);

      if (sOdo !== null && eOdo !== null && eOdo > sOdo) {
        dist = Math.round(eOdo - sOdo);
      }
      if (!origin.trim() && !destination.trim() && (dist === null || dist <= 0)) {
        setErrorMsg('Συμπληρώστε αφετηρία/προορισμό ή απόσταση διαδρομής.');
        return;
      }
      if (sOdo !== null && eOdo !== null && eOdo < sOdo) {
        setErrorMsg('Ο τελικός χιλιομετρητής δεν μπορεί να είναι μικρότερος από τον αρχικό.');
        return;
      }
      if (eOdo !== null && eOdo > 0) finalOdo = eOdo;
      else if (sOdo !== null && dist !== null && dist > 0) finalOdo = Math.round(sOdo + dist);

      if (origin.trim()) metadata.origin = origin.trim();
      if (destination.trim()) metadata.destination = destination.trim();
      if (sOdo !== null && sOdo > 0) metadata.startOdometerKm = Math.round(sOdo);
      if (finalOdo !== undefined) metadata.endOdometerKm = Math.round(finalOdo);
      if (dist !== null && dist > 0) metadata.distanceKm = Math.round(dist * 10) / 10;
      metadata.purpose = purpose;
    } else if (activeType === 'odometer') {
      const odo = parseLocaleDecimal(odometerKm);
      if (odo === null || odo <= 0) {
        setErrorMsg('Εισαγάγετε έγκυρη ένδειξη χιλιομετρητή (km).');
        return;
      }
      finalOdo = odo;
    }

    setSaving(true);
    try {
      await saveGenericEntry({
        id: editingEntry?.id,
        type: activeType,
        vehicleId,
        dateTime: dt,
        odometerKm: finalOdo,
        amount: finalAmount,
        categoryId: categoryId || undefined,
        vendorId: activeType === 'service' ? vendorId || undefined : undefined,
        paymentMethodId:
          activeType === 'expense' || activeType === 'service' || activeType === 'income'
            ? paymentMethodId || undefined
            : undefined,
        driver: driver || undefined,
        notes: notes || undefined,
        metadata,
      });

      showToast(
        editingEntry
          ? `Η καταχώρηση (${meta.label}) ενημερώθηκε.`
          : `Η καταχώρηση (${meta.label}) αποθηκεύτηκε.`
      );
      closeEntrySheet();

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
    if (!editingEntry) return;
    if (!window.confirm(`Να διαγραφεί αυτή η καταχώρηση (${meta.label});`)) return;
    await deleteGenericEntry(editingEntry.id);
    showToast(`Η καταχώρηση (${meta.label}) διαγράφηκε.`, 'info');
    closeEntrySheet();
    if (autoSyncEnabled && navigator.onLine) {
      setIsSyncing(true);
      runSyncNow().finally(() => setIsSyncing(false));
    }
  };

  if (!open) return null;

  const formId = `${baseId}-entry-form`;

  return (
    <SheetModal
      open={open}
      onClose={closeEntrySheet}
      title={editingEntry ? EDIT_TITLES[activeType] : NEW_TITLES[activeType]}
      subtitle={SUBTITLES[activeType]}
      headerClassName="text-white"
      footer={
        <div className="flex items-center gap-2.5">
          {editingEntry && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Διαγραφή καταχώρησης"
              className="w-11 h-11 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/20 shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={closeEntrySheet}
            className="px-4 py-3 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="submit"
            form={formId}
            disabled={saving}
            style={{ backgroundColor: meta.color }}
            className="flex-1 py-3 rounded-xl hover:brightness-110 active:scale-[0.99] text-white font-bold text-sm shadow-sm disabled:opacity-60 transition-all"
          >
            {saving ? 'Αποθήκευση...' : editingEntry ? 'Ενημέρωση' : 'Αποθήκευση'}
          </button>
        </div>
      }
    >
      {/* Color accent strip under header */}
      <div
        className="-mx-5 -mt-4 mb-4 px-5 py-2 flex items-center gap-2 text-xs font-semibold text-white"
        style={{ backgroundColor: meta.color }}
      >
        <meta.icon className="w-4 h-4 shrink-0" />
        <span>{meta.label}</span>
      </div>

      <form id={formId} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Vehicle & Date/Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${baseId}-veh`}
              className="block text-xs font-semibold text-secondary mb-1"
            >
              Όχημα
            </label>
            <select
              id={`${baseId}-veh`}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.brand} {v.model})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${baseId}-dt`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Calendar className="w-3.5 h-3.5" />
              Ημερομηνία & Ώρα
            </label>
            <input
              id={`${baseId}-dt`}
              type="datetime-local"
              required
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
            />
          </div>
        </div>

        {/* Category + Amount for Expense / Service / Income */}
        {(activeType === 'expense' || activeType === 'service' || activeType === 'income') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${baseId}-cat`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
              >
                <Tag className="w-3.5 h-3.5" />
                {activeType === 'service' ? 'Τύπος επισκευής' : 'Κατηγορία'}
              </label>
              <select
                id={`${baseId}-cat`}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
              >
                {categoriesForType.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-amount`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
              >
                <Euro className="w-3.5 h-3.5" />
                {activeType === 'income' ? 'Ποσό εσόδου (€)' : 'Ποσό / Κόστος (€)'}
              </label>
              <input
                id={`${baseId}-amount`}
                type="text"
                inputMode="decimal"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="π.χ. 45,00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-bold outline-none focus:border-strong"
              />
            </div>
          </div>
        )}

        {/* Service-specific Workshop & Parts */}
        {activeType === 'service' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${baseId}-ws`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
              >
                <Wrench className="w-3.5 h-3.5" />
                Τύπος συνεργείου
              </label>
              <select
                id={`${baseId}-ws`}
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
              >
                <option value="">— Προαιρετικό —</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-ws-name`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
              >
                <Building2 className="w-3.5 h-3.5" />
                Επωνυμία συνεργείου
              </label>
              <input
                id={`${baseId}-ws-name`}
                type="text"
                value={workshopName}
                onChange={(e) => setWorkshopName(e.target.value)}
                placeholder="π.χ. Toyota Κηφισιάς"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor={`${baseId}-parts`}
                className="block text-xs font-semibold text-secondary mb-1"
              >
                Ανταλλακτικά / Εργασίες (προαιρετικό)
              </label>
              <input
                id={`${baseId}-parts`}
                type="text"
                value={parts}
                onChange={(e) => setParts(e.target.value)}
                placeholder="π.χ. Λάδια 5W-30, φίλτρο λαδιού, τακάκια"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
              />
            </div>
          </div>
        )}

        {/* Expense Place / Income Source */}
        {activeType === 'expense' && (
          <div>
            <label
              htmlFor={`${baseId}-place`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <MapPin className="w-3.5 h-3.5" />
              Τόπος / Πάροχος (προαιρετικό)
            </label>
            <input
              id={`${baseId}-place`}
              type="text"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="π.χ. Αττική Οδός, Πάρκινγκ κέντρου"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
            />
          </div>
        )}

        {activeType === 'income' && (
          <div>
            <label
              htmlFor={`${baseId}-source`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Building2 className="w-3.5 h-3.5" />
              Πηγή / Πελάτης (προαιρετικό)
            </label>
            <input
              id={`${baseId}-source`}
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="π.χ. Εταιρεία, πελάτης, πλατφόρμα"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
            />
          </div>
        )}

        {/* Trip Fields */}
        {activeType === 'trip' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`${baseId}-origin`}
                  className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Αφετηρία
                </label>
                <input
                  id={`${baseId}-origin`}
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="π.χ. Αθήνα"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
                />
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-dest`}
                  className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Προορισμός
                </label>
                <input
                  id={`${baseId}-dest`}
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="π.χ. Θεσσαλονίκη"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#1E88E5]/[0.07] border border-[#1E88E5]/25 space-y-2.5">
              <div className="text-[11px] font-semibold text-[#1565C0] dark:text-[#64b5f6]">
                Χιλιομετρητής & Απόσταση διαδρομής
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor={`${baseId}-sodo`}
                    className="block text-[11px] font-semibold text-secondary mb-1"
                  >
                    Αρχικά χλμ
                  </label>
                  <input
                    id={`${baseId}-sodo`}
                    type="text"
                    inputMode="numeric"
                    value={startOdo}
                    onChange={(e) => handleStartOdoChange(e.target.value)}
                    placeholder={lastOdometer > 0 ? String(lastOdometer) : '45000'}
                    className="w-full px-2.5 py-2.5 rounded-xl border border-subtle bg-card text-primary text-sm font-bold text-center outline-none focus:border-[#1E88E5]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${baseId}-eodo`}
                    className="block text-[11px] font-semibold text-secondary mb-1"
                  >
                    Τελικά χλμ
                  </label>
                  <input
                    id={`${baseId}-eodo`}
                    type="text"
                    inputMode="numeric"
                    value={endOdo}
                    onChange={(e) => handleEndOdoChange(e.target.value)}
                    placeholder={lastOdometer > 0 ? String(lastOdometer + 120) : '45120'}
                    className="w-full px-2.5 py-2.5 rounded-xl border border-subtle bg-card text-primary text-sm font-bold text-center outline-none focus:border-[#1E88E5]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${baseId}-dist`}
                    className="block text-[11px] font-semibold text-secondary mb-1"
                  >
                    Απόσταση (km)
                  </label>
                  <input
                    id={`${baseId}-dist`}
                    type="text"
                    inputMode="decimal"
                    value={distanceKm}
                    onChange={(e) => handleDistanceChange(e.target.value)}
                    placeholder="120"
                    className="w-full px-2.5 py-2.5 rounded-xl border border-subtle bg-card text-primary text-sm font-bold text-center outline-none focus:border-[#1E88E5]"
                  />
                </div>
              </div>
              {odoWarning && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                  {odoWarning}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-secondary mb-1.5">
                Σκοπός διαδρομής
              </span>
              <div className="grid grid-cols-3 gap-2">
                {TRIP_PURPOSES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPurpose(p.value)}
                    className={`py-2 px-2 rounded-xl border text-xs font-semibold transition-colors ${
                      purpose === p.value
                        ? 'border-[#1E88E5] bg-[#1E88E5]/12 text-[#1565C0] dark:text-[#64b5f6]'
                        : 'border-subtle bg-elevated text-secondary hover:text-primary'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Odometer for non-trip forms */}
        {activeType !== 'trip' && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor={`${baseId}-odo`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary"
              >
                <Gauge className="w-3.5 h-3.5" />
                Χιλιομετρητής (km){activeType === 'odometer' ? ' *' : ' (προαιρετικό)'}
              </label>
              {lastOdometer > 0 && (
                <span className="text-[11px] text-muted">
                  Τελευταίος: <strong className="text-secondary">{formatKm(lastOdometer)}</strong>
                </span>
              )}
            </div>
            <input
              id={`${baseId}-odo`}
              type="text"
              inputMode="numeric"
              required={activeType === 'odometer'}
              value={odometerKm}
              onChange={(e) => setOdometerKm(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={
                lastOdometer > 0 ? String(lastOdometer + (activeType === 'odometer' ? 100 : 0)) : 'π.χ. 45500'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-strong"
            />
            {activeType === 'odometer' && odoDelta !== null && odoDelta > 0 && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mt-1">
                +{formatNumber(odoDelta, 0)} χλμ από την τελευταία καταγραφή
              </p>
            )}
            {odoWarning && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1 leading-snug">
                {odoWarning}
              </p>
            )}
          </div>
        )}

        {/* Payment Method & Driver */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(activeType === 'expense' || activeType === 'service' || activeType === 'income') && (
            <div>
              <label
                htmlFor={`${baseId}-pm`}
                className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {activeType === 'income' ? 'Μέθοδος είσπραξης' : 'Μέθοδος πληρωμής'}
              </label>
              <select
                id={`${baseId}-pm`}
                value={paymentMethodId}
                onChange={(e) => setPaymentMethodId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
              >
                <option value="">— Προαιρετικό —</option>
                {paymentMethods.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            className={
              activeType === 'trip' || activeType === 'odometer' ? 'sm:col-span-2' : ''
            }
          >
            <label
              htmlFor={`${baseId}-driver`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <User className="w-3.5 h-3.5" />
              Οδηγός
            </label>
            <input
              id={`${baseId}-driver`}
              type="text"
              value={driver}
              onChange={(e) => setDriver(e.target.value)}
              placeholder="π.χ. Κώστας"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
            />
          </div>
        </div>

        {/* Notes */}
        <div>
          <label
            htmlFor={`${baseId}-notes`}
            className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
          >
            <FileText className="w-3.5 h-3.5" />
            Σημειώσεις
          </label>
          <textarea
            id={`${baseId}-notes`}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Προαιρετικές λεπτομέρειες, αριθμός απόδειξης..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong resize-none"
          />
        </div>
      </form>
    </SheetModal>
  );
}
