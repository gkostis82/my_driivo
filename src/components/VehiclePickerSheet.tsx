import { useNavigate } from 'react-router-dom';
import { Car, Check, Plus, Settings2, Star } from 'lucide-react';
import type { Vehicle } from '../types/models';
import { formatKm } from '../lib/format';
import { updateSettings } from '../db/operations';
import { isDemoRecord } from '../db/seed';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface VehiclePickerSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
}

export function VehiclePickerSheet({ vehicles, activeVehicle }: VehiclePickerSheetProps) {
  const navigate = useNavigate();
  const { vehiclePickerOpen, setVehiclePickerOpen, setActiveVehicleId, showToast } =
    useAppStore();

  const handleClose = () => {
    setVehiclePickerOpen(false);
  };

  const handleSelect = async (v: Vehicle) => {
    setActiveVehicleId(v.id);
    await updateSettings({ activeVehicleId: v.id });
    setVehiclePickerOpen(false);
    showToast(`Ενεργό όχημα: ${v.name}`, 'info');
  };

  const handleManageVehicles = () => {
    setVehiclePickerOpen(false);
    navigate('/vehicles');
  };

  return (
    <SheetModal
      open={vehiclePickerOpen}
      onClose={handleClose}
      title="Επιλογή οχήματος"
      subtitle={`${vehicles.length} ${vehicles.length === 1 ? 'ενεργό όχημα' : 'ενεργά οχήματα'}`}
      maxWidthClass="md:max-w-md"
      footer={
        <button
          type="button"
          onClick={handleManageVehicles}
          className="w-full py-2.5 px-4 rounded-xl bg-petrol hover:brightness-110 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
        >
          <Settings2 className="w-4 h-4" />
          <span>Διαχείριση οχημάτων & Προσθήκη νέου</span>
        </button>
      }
    >
      <div className="space-y-2.5">
        {vehicles.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-elevated border border-subtle space-y-3">
            <Car className="w-8 h-8 text-muted mx-auto" />
            <div className="text-sm font-semibold text-primary">
              Δεν υπάρχουν ενεργά οχήματα
            </div>
            <button
              type="button"
              onClick={handleManageVehicles}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-petrol text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>Προσθήκη οχήματος</span>
            </button>
          </div>
        ) : (
          vehicles.map((v) => {
            const isSelected = v.id === activeVehicle?.id;
            const demo = isDemoRecord(v);
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelect(v)}
                className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-colors ${
                  isSelected
                    ? 'border-[#006978] dark:border-[#4dd0e1] bg-petrol-soft'
                    : 'border-subtle bg-elevated hover:border-strong'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-full bg-petrol text-white flex items-center justify-center shrink-0">
                    <Car className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-primary truncate">{v.name}</span>
                      {v.isDefault && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          Προεπιλογή
                        </span>
                      )}
                      {demo && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold">
                          DEMO
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-secondary truncate">
                      {v.brand} {v.model}
                      {v.year ? ` (${v.year})` : ''}
                      {v.plate ? ` • ${v.plate}` : ''}
                    </div>
                    <div className="text-xs font-medium text-muted mt-0.5">
                      Τρέχων: {formatKm(v.currentOdometerKm)}
                      {v.tankCapacityL ? ` • ${v.tankCapacityL}L` : ''}
                    </div>
                  </div>
                </div>

                {isSelected && (
                  <span className="w-7 h-7 rounded-full bg-[#006978] text-white flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4" />
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </SheetModal>
  );
}
