import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Car,
  FileText,
  Fuel,
  Gauge,
  Hash,
  Star,
} from 'lucide-react';
import type { CatalogItem, Vehicle } from '../types/models';
import { saveVehicle } from '../db/operations';
import { parseLocaleDecimal } from '../lib/format';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface VehicleFormSheetProps {
  open: boolean;
  onClose: () => void;
  editingVehicle: Vehicle | null;
  catalogs: CatalogItem[];
  autoSyncEnabled: boolean;
  onSaved?: (vehicle: Vehicle) => void;
}

export function VehicleFormSheet({
  open,
  onClose,
  editingVehicle,
  catalogs,
  autoSyncEnabled,
  onSaved,
}: VehicleFormSheetProps) {
  const baseId = useId();
  const { setActiveVehicleId, showToast, setIsSyncing } = useAppStore();

  const fuelTypes = useMemo(() => {
    const active = catalogs
      .filter((c) => c.kind === 'fuel_type' && !c.deletedAt && c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (!editingVehicle) return active;
    // Also include any inactive fuel type already assigned to this vehicle
    const ids = new Set(active.map((c) => c.id));
    const extras = catalogs.filter(
      (c) =>
        c.kind === 'fuel_type' &&
        !c.deletedAt &&
        !ids.has(c.id) &&
        editingVehicle.fuelTypeIds.includes(c.id)
    );
    return [...active, ...extras];
  }, [catalogs, editingVehicle]);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [plate, setPlate] = useState('');
  const [tankCapacityL, setTankCapacityL] = useState('');
  const [initialOdometerKm, setInitialOdometerKm] = useState('');
  const [currentOdometerKm, setCurrentOdometerKm] = useState('');
  const [fuelTypeIds, setFuelTypeIds] = useState<string[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);

    if (editingVehicle) {
      setName(editingVehicle.name);
      setBrand(editingVehicle.brand);
      setModel(editingVehicle.model);
      setYear(editingVehicle.year ? String(editingVehicle.year) : '');
      setPlate(editingVehicle.plate ?? '');
      setTankCapacityL(
        editingVehicle.tankCapacityL ? String(editingVehicle.tankCapacityL) : ''
      );
      setInitialOdometerKm(String(editingVehicle.initialOdometerKm));
      setCurrentOdometerKm(String(editingVehicle.currentOdometerKm));
      setFuelTypeIds(
        editingVehicle.fuelTypeIds.length > 0
          ? editingVehicle.fuelTypeIds
          : fuelTypes[0]
            ? [fuelTypes[0].id]
            : []
      );
      setIsDefault(editingVehicle.isDefault);
      setNotes(editingVehicle.notes ?? '');
    } else {
      setName('');
      setBrand('');
      setModel('');
      setYear('');
      setPlate('');
      setTankCapacityL('');
      setInitialOdometerKm('0');
      setCurrentOdometerKm('');
      setFuelTypeIds(fuelTypes[0] ? [fuelTypes[0].id] : ['fuel_unleaded_95']);
      setIsDefault(false);
      setNotes('');
    }
  }, [open, editingVehicle, fuelTypes]);

  const toggleFuelType = (id: string) => {
    setFuelTypeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Εισαγάγετε όνομα οχήματος (π.χ. Honda PCX 125).');
      return;
    }

    const initOdo = parseLocaleDecimal(initialOdometerKm) ?? 0;
    const currOdo = currentOdometerKm.trim()
      ? parseLocaleDecimal(currentOdometerKm)
      : initOdo;

    if (currOdo === null || currOdo < 0) {
      setErrorMsg('Εισαγάγετε έγκυρο τρέχοντα χιλιομετρητή.');
      return;
    }
    if (currOdo < initOdo) {
      setErrorMsg('Ο τρέχων χιλιομετρητής δεν μπορεί να είναι μικρότερος από τον αρχικό.');
      return;
    }

    const parsedYear = year.trim() ? Number(year.trim()) : undefined;
    if (
      parsedYear !== undefined &&
      (!Number.isFinite(parsedYear) || parsedYear < 1950 || parsedYear > 2100)
    ) {
      setErrorMsg('Εισαγάγετε έγκυρο έτος κατασκευής (π.χ. 2023).');
      return;
    }

    const parsedTank = tankCapacityL.trim() ? parseLocaleDecimal(tankCapacityL) : undefined;
    if (tankCapacityL.trim() && (parsedTank == null || parsedTank <= 0)) {
      setErrorMsg('Εισαγάγετε έγκυρη χωρητικότητα ρεζερβουάρ σε λίτρα.');
      return;
    }

    if (fuelTypeIds.length === 0) {
      setErrorMsg('Επιλέξτε τουλάχιστον έναν τύπο καυσίμου.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveVehicle({
        id: editingVehicle?.id,
        name: name.trim(),
        brand: brand.trim(),
        model: model.trim(),
        year: parsedYear,
        plate: plate.trim() || undefined,
        tankCapacityL: parsedTank ?? undefined,
        initialOdometerKm: initOdo,
        currentOdometerKm: currOdo,
        fuelTypeIds,
        isDefault,
        notes: notes.trim() || undefined,
      });

      if (saved.isDefault) {
        setActiveVehicleId(saved.id);
      }

      showToast(
        editingVehicle
          ? `Το όχημα «${saved.name}» ενημερώθηκε.`
          : `Προστέθηκε το όχημα «${saved.name}».`
      );
      onSaved?.(saved);
      onClose();

      if (autoSyncEnabled && navigator.onLine) {
        setIsSyncing(true);
        runSyncNow().finally(() => setIsSyncing(false));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Σφάλμα αποθήκευσης οχήματος.');
    } finally {
      setSaving(false);
    }
  };

  const formId = `${baseId}-veh-form`;

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={editingVehicle ? 'Επεξεργασία οχήματος' : 'Νέο όχημα'}
      subtitle="Στοιχεία οχήματος, χιλιομετρητής & υποστηριζόμενα καύσιμα"
      footer={
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="submit"
            form={formId}
            disabled={saving}
            className="flex-1 py-3 rounded-xl bg-petrol hover:brightness-110 text-white font-bold text-sm shadow-sm disabled:opacity-60 transition-all"
          >
            {saving ? 'Αποθήκευση...' : editingVehicle ? 'Ενημέρωση' : 'Προσθήκη οχήματος'}
          </button>
        </div>
      }
    >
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

        {/* Vehicle Name */}
        <div>
          <label
            htmlFor={`${baseId}-name`}
            className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
          >
            <Car className="w-3.5 h-3.5" />
            Όνομα οχήματος *
          </label>
          <input
            id={`${baseId}-name`}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="π.χ. Honda PCX 125 ή Οικογενειακό"
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-[#006978]"
          />
        </div>

        {/* Brand & Model */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${baseId}-brand`}
              className="block text-xs font-semibold text-secondary mb-1"
            >
              Μάρκα
            </label>
            <input
              id={`${baseId}-brand`}
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="π.χ. Honda, Toyota"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
            />
          </div>
          <div>
            <label
              htmlFor={`${baseId}-model`}
              className="block text-xs font-semibold text-secondary mb-1"
            >
              Μοντέλο
            </label>
            <input
              id={`${baseId}-model`}
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="π.χ. PCX 125, Corolla Hybrid"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
            />
          </div>
        </div>

        {/* Year, Plate, Tank Capacity */}
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label
              htmlFor={`${baseId}-year`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Calendar className="w-3 h-3" />
              Έτος
            </label>
            <input
              id={`${baseId}-year`}
              type="text"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="2023"
              className="w-full px-3 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
            />
          </div>
          <div>
            <label
              htmlFor={`${baseId}-plate`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Hash className="w-3 h-3" />
              Πινακίδα
            </label>
            <input
              id={`${baseId}-plate`}
              type="text"
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              placeholder="ΙΚΖ-4820"
              className="w-full px-3 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm uppercase outline-none focus:border-[#006978]"
            />
          </div>
          <div>
            <label
              htmlFor={`${baseId}-tank`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Fuel className="w-3 h-3" />
              Ρεζερβουάρ (L)
            </label>
            <input
              id={`${baseId}-tank`}
              type="text"
              inputMode="decimal"
              value={tankCapacityL}
              onChange={(e) => setTankCapacityL(e.target.value.replace(/[^0-9.,]/g, ''))}
              placeholder="8,1"
              className="w-full px-3 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
            />
          </div>
        </div>

        {/* Initial & Current Odometer */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${baseId}-init-odo`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Gauge className="w-3.5 h-3.5" />
              Αρχικός χιλιομετρητής (km)
            </label>
            <input
              id={`${baseId}-init-odo`}
              type="text"
              inputMode="numeric"
              value={initialOdometerKm}
              onChange={(e) => setInitialOdometerKm(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="0"
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-[#006978]"
            />
          </div>
          <div>
            <label
              htmlFor={`${baseId}-curr-odo`}
              className="flex items-center gap-1 text-xs font-semibold text-secondary mb-1"
            >
              <Gauge className="w-3.5 h-3.5" />
              Τρέχων χιλιομετρητής (km)
            </label>
            <input
              id={`${baseId}-curr-odo`}
              type="text"
              inputMode="numeric"
              value={currentOdometerKm}
              onChange={(e) => setCurrentOdometerKm(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={initialOdometerKm || '0'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-[#006978]"
            />
          </div>
        </div>

        {/* Supported Fuel Types (Multi-select) */}
        <fieldset className="space-y-2">
          <legend className="flex items-center gap-1 text-xs font-semibold text-secondary">
            <Fuel className="w-3.5 h-3.5" />
            Υποστηριζόμενοι τύποι καυσίμου
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {fuelTypes.map((ft) => {
              const checked = fuelTypeIds.includes(ft.id);
              return (
                <label
                  key={ft.id}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs font-semibold transition-colors ${
                    checked
                      ? 'border-[#006978] dark:border-[#4dd0e1] bg-petrol-soft text-primary'
                      : 'border-subtle bg-elevated text-secondary hover:text-primary'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleFuelType(ft.id)}
                    className="w-4 h-4 accent-[#006978] rounded shrink-0"
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: ft.color ?? '#F57C00' }}
                  />
                  <span className="truncate">
                    {ft.name}
                    {!ft.isActive ? ' (ανενεργό)' : ''}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Default Vehicle Toggle */}
        <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-subtle bg-elevated cursor-pointer">
          <div className="flex items-center gap-2.5 min-w-0">
            <Star className="w-4 h-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-primary">
                Προεπιλεγμένο όχημα
              </div>
              <div className="text-xs text-muted mt-0.5">
                Επιλέγεται αυτόματα κατά την εκκίνηση της εφαρμογής
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="w-5 h-5 accent-[#006978] shrink-0"
          />
        </label>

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
            placeholder="π.χ. VIN, ασφαλιστική εταιρεία, πίεση ελαστικών..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978] resize-none"
          />
        </div>
      </form>
    </SheetModal>
  );
}
