import { useEffect, useState } from 'react';
import { Check, Pencil, Car } from 'lucide-react';
import type { Vehicle } from '../types/models';
import { formatKm } from '../lib/format';
import { updateSettings, updateVehicleProfile } from '../db/operations';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface VehiclePickerSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
}

export function VehiclePickerSheet({ vehicles, activeVehicle }: VehiclePickerSheetProps) {
  const { vehiclePickerOpen, setVehiclePickerOpen, setActiveVehicleId, showToast } = useAppStore();
  const [editing, setEditing] = useState(false);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [plate, setPlate] = useState('');
  const [tankCapacityL, setTankCapacityL] = useState('');
  const [initialOdometerKm, setInitialOdometerKm] = useState('');

  useEffect(() => {
    if (activeVehicle && editing) {
      setName(activeVehicle.name);
      setBrand(activeVehicle.brand);
      setModel(activeVehicle.model);
      setPlate(activeVehicle.plate ?? '');
      setTankCapacityL(activeVehicle.tankCapacityL ? String(activeVehicle.tankCapacityL) : '');
      setInitialOdometerKm(String(activeVehicle.initialOdometerKm));
    }
  }, [activeVehicle, editing]);

  const handleClose = () => {
    setEditing(false);
    setVehiclePickerOpen(false);
  };

  const handleSelect = async (v: Vehicle) => {
    setActiveVehicleId(v.id);
    await updateSettings({ activeVehicleId: v.id });
    setVehiclePickerOpen(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVehicle) return;
    await updateVehicleProfile(activeVehicle.id, {
      name: name.trim() || activeVehicle.name,
      brand: brand.trim() || activeVehicle.brand,
      model: model.trim() || activeVehicle.model,
      plate: plate.trim() || undefined,
      tankCapacityL: tankCapacityL ? Number(tankCapacityL.replace(',', '.')) || undefined : undefined,
      initialOdometerKm: Number(initialOdometerKm.replace(',', '.')) || activeVehicle.initialOdometerKm,
    });
    setEditing(false);
    showToast('Τα στοιχεία του οχήματος ενημερώθηκαν.');
  };

  return (
    <SheetModal
      open={vehiclePickerOpen}
      onClose={handleClose}
      title={editing ? 'Επεξεργασία οχήματος' : 'Επιλογή οχήματος'}
      subtitle={editing ? 'Προσαρμόστε τα στοιχεία του ενεργού οχήματος' : 'Η προσθήκη πολλαπλών οχημάτων έρχεται στη Φάση 3'}
    >
      {!editing ? (
        <div className="space-y-3">
          {vehicles.map((v) => {
            const isSelected = v.id === activeVehicle?.id;
            return (
              <div
                key={v.id}
                className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors ${
                  isSelected
                    ? 'border-[#006978] dark:border-[#4dd0e1] bg-petrol-soft'
                    : 'border-subtle bg-elevated'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelect(v)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <div className="w-11 h-11 rounded-full bg-petrol text-white flex items-center justify-center shrink-0">
                    <Car className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-primary truncate">{v.name}</span>
                      {v.isDemo && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold">
                          DEMO
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-secondary truncate">
                      {v.brand} {v.model}
                      {v.plate ? ` • ${v.plate}` : ''}
                    </div>
                    <div className="text-xs font-medium text-muted mt-0.5">
                      Τρέχων: {formatKm(v.currentOdometerKm)}
                      {v.tankCapacityL ? ` • Δεξαμενή ${v.tankCapacityL}L` : ''}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isSelected && (
                    <span className="w-7 h-7 rounded-full bg-[#006978] text-white flex items-center justify-center">
                      <Check className="w-4 h-4" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveVehicleId(v.id);
                      setEditing(true);
                    }}
                    aria-label="Επεξεργασία οχήματος"
                    className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-secondary"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">Όνομα οχήματος</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Μάρκα</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Μοντέλο</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Πινακίδα</label>
              <input
                type="text"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="π.χ. ΙΚΖ-4820"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Χωρητικότητα δεξαμενής (L)</label>
              <input
                type="text"
                inputMode="decimal"
                value={tankCapacityL}
                onChange={(e) => setTankCapacityL(e.target.value)}
                placeholder="π.χ. 45"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">Αρχικός χιλιομετρητής (km)</label>
            <input
              type="text"
              inputMode="numeric"
              value={initialOdometerKm}
              onChange={(e) => setInitialOdometerKm(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary outline-none focus:border-[#006978]"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex-1 py-2.5 rounded-xl border border-subtle text-secondary font-medium hover:bg-elevated"
            >
              Ακύρωση
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-petrol text-white font-semibold hover:brightness-110"
            >
              Αποθήκευση
            </button>
          </div>
        </form>
      )}
    </SheetModal>
  );
}
