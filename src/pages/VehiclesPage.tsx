import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRightLeft,
  Award,
  BarChart3,
  Car,
  Check,
  Droplets,
  Fuel,
  Gauge,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  CatalogItem,
  FuelLog,
  GenericEntry,
  Reminder,
  Vehicle,
} from '../types/models';
import {
  archiveVehicle,
  setDefaultVehicle,
  softDeleteVehicle,
  updateSettings,
} from '../db/operations';
import { isDemoRecord } from '../db/seed';
import { computeFleetComparison } from '../lib/fleetMath';
import type { DateRangePreset } from '../lib/reportsMath';
import {
  formatConsumption,
  formatCurrency,
  formatKm,
  formatNumber,
} from '../lib/format';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from '../components/SheetModal';
import { VehicleFormSheet } from '../components/VehicleFormSheet';
import { TransferRecordsSheet } from '../components/TransferRecordsSheet';

interface VehiclesPageProps {
  allVehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
  catalogs: CatalogItem[];
  autoSyncEnabled: boolean;
}

type VehiclesTab = 'list' | 'compare';

const FLEET_PRESETS: Array<{ key: DateRangePreset; label: string }> = [
  { key: 'all', label: 'Όλος ο χρόνος' },
  { key: 'this_year', label: 'Φέτος' },
  { key: '6m', label: '6 μήνες' },
  { key: '3m', label: '3 μήνες' },
];

export function VehiclesPage({
  allVehicles,
  activeVehicle,
  fuelLogs,
  entries,
  reminders,
  catalogs,
  autoSyncEnabled,
}: VehiclesPageProps) {
  const navigate = useNavigate();
  const baseId = useId();
  const { setActiveVehicleId, showToast, setIsSyncing } = useAppStore();

  const [tab, setTab] = useState<VehiclesTab>('list');
  const [fleetPreset, setFleetPreset] = useState<DateRangePreset>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [transferFromId, setTransferFromId] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [deleteLinked, setDeleteLinked] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const activeVehicles = useMemo(
    () => allVehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [allVehicles]
  );
  const archivedVehicles = useMemo(
    () => allVehicles.filter((v) => !v.deletedAt && v.isArchived),
    [allVehicles]
  );

  const catalogById = useMemo(
    () => new Map(catalogs.map((c) => [c.id, c])),
    [catalogs]
  );

  const linkedCountsByVehicle = useMemo(() => {
    const map = new Map<string, { fuel: number; entries: number; reminders: number; total: number }>();
    const bump = (vid: string, field: 'fuel' | 'entries' | 'reminders') => {
      const prev = map.get(vid) ?? { fuel: 0, entries: 0, reminders: 0, total: 0 };
      prev[field]++;
      prev.total++;
      map.set(vid, prev);
    };
    fuelLogs.filter((l) => !l.deletedAt).forEach((l) => bump(l.vehicleId, 'fuel'));
    entries.filter((e) => !e.deletedAt).forEach((e) => bump(e.vehicleId, 'entries'));
    reminders.filter((r) => !r.deletedAt).forEach((r) => bump(r.vehicleId, 'reminders'));
    return map;
  }, [fuelLogs, entries, reminders]);

  const fleet = useMemo(
    () =>
      computeFleetComparison({
        vehicles: activeVehicles,
        fuelLogs,
        entries,
        preset: fleetPreset,
      }),
    [activeVehicles, fuelLogs, entries, fleetPreset]
  );

  const triggerSyncIfEnabled = () => {
    if (autoSyncEnabled && navigator.onLine) {
      setIsSyncing(true);
      runSyncNow().finally(() => setIsSyncing(false));
    }
  };

  const handleSelectActive = async (v: Vehicle) => {
    setActiveVehicleId(v.id);
    await updateSettings({ activeVehicleId: v.id });
    showToast(`Ενεργό όχημα: ${v.name}`, 'info');
  };

  const handleSetDefault = async (v: Vehicle) => {
    await setDefaultVehicle(v.id);
    setActiveVehicleId(v.id);
    showToast(`Το «${v.name}» ορίστηκε ως προεπιλεγμένο όχημα.`);
    triggerSyncIfEnabled();
  };

  const handleToggleArchive = async (v: Vehicle, archive: boolean) => {
    const res = await archiveVehicle(v.id, archive);
    if (res.nextActiveVehicleId !== undefined) {
      setActiveVehicleId(res.nextActiveVehicleId);
    }
    showToast(
      archive
        ? `Το όχημα «${v.name}» αρχειοθετήθηκε.`
        : `Το όχημα «${v.name}» επανήλθε στα ενεργά.`,
      'info'
    );
    triggerSyncIfEnabled();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await softDeleteVehicle(deleteTarget.id, deleteLinked);
      setActiveVehicleId(res.nextActiveVehicleId);
      showToast(
        res.deletedLinked > 0
          ? `Διαγράφηκε το «${deleteTarget.name}» και ${res.deletedLinked} συνδεδεμένες εγγραφές.`
          : `Διαγράφηκε το «${deleteTarget.name}».`,
        'info'
      );
      setDeleteTarget(null);
      triggerSyncIfEnabled();
    } finally {
      setDeleting(false);
    }
  };

  const deleteLinkedStats = deleteTarget
    ? linkedCountsByVehicle.get(deleteTarget.id) ?? { fuel: 0, entries: 0, reminders: 0, total: 0 }
    : { fuel: 0, entries: 0, reminders: 0, total: 0 };

  const maxFleetCost = Math.max(1, ...fleet.items.map((i) => i.totalCost));
  const maxFleetCostPerKm = Math.max(0.01, ...fleet.items.map((i) => i.costPerKm ?? 0));
  const maxFleetConsumption = Math.max(1, ...fleet.items.map((i) => i.avgConsumptionL100 ?? 0));

  return (
    <div className="max-w-4xl mx-auto pb-28 lg:pb-12">
      {/* Header Strip */}
      <div className="px-3.5 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/more')}
            aria-label="Επιστροφή στις ρυθμίσεις"
            className="w-9 h-9 rounded-full bg-card border border-subtle flex items-center justify-center text-secondary hover:text-primary shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-primary truncate">
              Οχήματα & Στόλος
            </h1>
            <p className="text-xs text-muted">
              {activeVehicles.length} ενεργά
              {archivedVehicles.length > 0 ? ` • ${archivedVehicles.length} αρχειοθετημένα` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingVehicle(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-petrol hover:brightness-110 text-white text-xs font-bold shadow-xs shrink-0 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Νέο όχημα</span>
        </button>
      </div>

      {/* Tabs Bar: Τα Οχήματά μου | Σύγκριση Στόλου */}
      <div className="px-3.5 sm:px-5 mb-4">
        <div
          role="tablist"
          aria-label="Προβολή οχημάτων"
          className="grid grid-cols-2 bg-card rounded-2xl border border-subtle p-1 gap-1"
        >
          <button
            id={`${baseId}-tab-list`}
            type="button"
            role="tab"
            aria-selected={tab === 'list'}
            onClick={() => setTab('list')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              tab === 'list'
                ? 'bg-petrol text-white shadow-xs'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>Τα Οχήματά μου</span>
          </button>

          <button
            id={`${baseId}-tab-compare`}
            type="button"
            role="tab"
            aria-selected={tab === 'compare'}
            onClick={() => setTab('compare')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              tab === 'compare'
                ? 'bg-petrol text-white shadow-xs'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Σύγκριση Στόλου</span>
            {activeVehicles.length >= 2 && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  tab === 'compare'
                    ? 'bg-white/20 text-white'
                    : 'bg-petrol-soft text-[#006978] dark:text-[#4dd0e1]'
                }`}
              >
                {activeVehicles.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="px-3.5 sm:px-5 space-y-5">
        {/* TAB 1: Vehicle Management List */}
        {tab === 'list' && (
          <div role="tabpanel" aria-labelledby={`${baseId}-tab-list`} className="space-y-5">
            {/* Quick Maintenance Tool: Transfer Records */}
            {allVehicles.filter((v) => !v.deletedAt).length >= 2 && (
              <div className="bg-card rounded-2xl border border-subtle p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center shrink-0">
                    <ArrowRightLeft className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-primary">
                      Μεταφορά εγγραφών σε άλλο όχημα
                    </div>
                    <div className="text-[11px] text-muted truncate">
                      Μετακινήστε εύκολα ιστορικό & υπενθυμίσεις μεταξύ οχημάτων
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTransferFromId(activeVehicle?.id ?? activeVehicles[0]?.id ?? null);
                    setTransferOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-strong text-xs font-semibold text-primary hover:bg-elevated shrink-0"
                >
                  Μεταφορά
                </button>
              </div>
            )}

            {/* Active Vehicles */}
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
                Ενεργά Οχήματα ({activeVehicles.length})
              </h2>

              {activeVehicles.length === 0 ? (
                <div className="bg-card rounded-3xl border border-subtle p-8 text-center space-y-3">
                  <Car className="w-10 h-10 text-muted mx-auto" />
                  <div className="text-base font-bold text-primary">
                    Δεν υπάρχει ενεργό όχημα
                  </div>
                  <p className="text-xs text-secondary max-w-xs mx-auto">
                    Προσθέστε το πρώτο σας όχημα (αυτοκίνητο, μοτοσυκλέτα ή σκούτερ) για να
                    ξεκινήσετε την καταγραφή.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVehicle(null);
                      setFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-petrol text-white text-xs font-bold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Προσθήκη οχήματος</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeVehicles.map((v) => {
                    const isActive = v.id === activeVehicle?.id;
                    const linked = linkedCountsByVehicle.get(v.id) ?? {
                      fuel: 0,
                      entries: 0,
                      reminders: 0,
                      total: 0,
                    };
                    const demo = isDemoRecord(v);
                    const fuelNames = v.fuelTypeIds
                      .map((fid) => catalogById.get(fid)?.name)
                      .filter(Boolean);

                    return (
                      <article
                        key={v.id}
                        className={`bg-card rounded-2xl border p-4 space-y-3 transition-colors ${
                          isActive
                            ? 'border-[#006978] dark:border-[#4dd0e1] ring-1 ring-[#006978]/20'
                            : 'border-subtle'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-petrol text-white'
                                  : 'bg-elevated text-secondary'
                              }`}
                            >
                              <Car className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <h3 className="font-bold text-[15px] text-primary truncate">
                                  {v.name}
                                </h3>
                                {isActive && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-petrol-soft text-[#006978] dark:text-[#4dd0e1]">
                                    <Check className="w-3 h-3" />
                                    Ενεργό
                                  </span>
                                )}
                                {v.isDefault && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                                    <Star className="w-3 h-3 fill-current" />
                                    Προεπιλογή
                                  </span>
                                )}
                                {demo && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                                    DEMO
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-secondary mt-0.5">
                                {v.brand} {v.model}
                                {v.year ? ` (${v.year})` : ''}
                                {v.plate ? ` • ${v.plate}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-sm font-bold text-primary">
                              {formatKm(v.currentOdometerKm)}
                            </div>
                            <div className="text-[11px] text-muted">
                              {linked.total} {linked.total === 1 ? 'εγγραφή' : 'εγγραφές'}
                            </div>
                          </div>
                        </div>

                        {/* Metadata badges */}
                        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-secondary">
                          <span className="inline-flex items-center gap-1">
                            <Gauge className="w-3.5 h-3.5 text-muted" />
                            Αρχικός: {formatKm(v.initialOdometerKm)}
                          </span>
                          {v.tankCapacityL && (
                            <span className="inline-flex items-center gap-1">
                              <Fuel className="w-3.5 h-3.5 text-muted" />
                              Ρεζερβουάρ: {v.tankCapacityL} L
                            </span>
                          )}
                          {fuelNames.length > 0 && (
                            <span className="text-muted">• {fuelNames.join(', ')}</span>
                          )}
                        </div>

                        {v.notes && (
                          <p className="text-xs text-muted italic line-clamp-2">«{v.notes}»</p>
                        )}

                        {/* Action Bar */}
                        <div className="pt-2.5 border-t border-subtle flex items-center flex-wrap gap-1.5">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => handleSelectActive(v)}
                              className="px-2.5 py-1.5 rounded-xl bg-petrol text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Επιλογή</span>
                            </button>
                          )}

                          {!v.isDefault && (
                            <button
                              type="button"
                              onClick={() => handleSetDefault(v)}
                              className="px-2.5 py-1.5 rounded-xl bg-elevated border border-subtle text-secondary hover:text-primary text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Star className="w-3.5 h-3.5" />
                              <span>Προεπιλογή</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingVehicle(v);
                              setFormOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-elevated border border-subtle text-secondary hover:text-primary text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Επεξεργασία</span>
                          </button>

                          {allVehicles.filter((x) => !x.deletedAt).length >= 2 &&
                            linked.total > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTransferFromId(v.id);
                                  setTransferOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-elevated border border-subtle text-secondary hover:text-primary text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Μεταφορά</span>
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => handleToggleArchive(v, true)}
                            className="px-2.5 py-1.5 rounded-xl bg-elevated border border-subtle text-secondary hover:text-primary text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Αρχειοθέτηση</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setDeleteLinked(true);
                              setDeleteTarget(v);
                            }}
                            className="ml-auto px-2.5 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Διαγραφή</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Archived Vehicles Section */}
            {archivedVehicles.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
                  Αρχειοθετημένα Οχήματα ({archivedVehicles.length})
                </h2>
                <div className="space-y-2.5">
                  {archivedVehicles.map((v) => {
                    const linked = linkedCountsByVehicle.get(v.id)?.total ?? 0;
                    return (
                      <article
                        key={v.id}
                        className="bg-card/75 rounded-2xl border border-subtle p-3.5 flex items-center justify-between gap-3 flex-wrap"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-elevated text-muted flex items-center justify-center shrink-0">
                            <Archive className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-secondary truncate">
                              {v.name}
                            </div>
                            <div className="text-xs text-muted truncate">
                              {v.brand} {v.model} • {formatKm(v.currentOdometerKm)} • {linked}{' '}
                              εγγραφές
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleArchive(v, false)}
                            className="px-3 py-1.5 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] text-xs font-semibold inline-flex items-center gap-1 hover:brightness-95"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Επαναφορά</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteLinked(true);
                              setDeleteTarget(v);
                            }}
                            aria-label={`Διαγραφή ${v.name}`}
                            className="w-8 h-8 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: Fleet Comparison */}
        {tab === 'compare' && (
          <div role="tabpanel" aria-labelledby={`${baseId}-tab-compare`} className="space-y-4">
            {activeVehicles.length < 2 ? (
              <div className="bg-card rounded-3xl border border-subtle p-8 text-center space-y-3">
                <BarChart3 className="w-10 h-10 text-muted mx-auto" />
                <h2 className="text-base font-bold text-primary">
                  Προσθέστε τουλάχιστον 2 ενεργά οχήματα
                </h2>
                <p className="text-xs text-secondary max-w-sm mx-auto">
                  Η «Σύγκριση Στόλου» συγκρίνει συνολικό κόστος, καύσιμα, επισκευές/δαπάνες,
                  χιλιόμετρα, κατανάλωση L/100km και κόστος €/km μεταξύ των οχημάτων σας.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingVehicle(null);
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-petrol text-white text-xs font-bold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Προσθήκη 2ου οχήματος</span>
                </button>
              </div>
            ) : (
              <>
                {/* Period Filter + Fleet Totals */}
                <section className="bg-card rounded-2xl border border-subtle p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {FLEET_PRESETS.map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          aria-pressed={fleetPreset === p.key}
                          onClick={() => setFleetPreset(p.key)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                            fleetPreset === p.key
                              ? 'bg-petrol text-white border-transparent'
                              : 'bg-elevated text-secondary border-subtle hover:text-primary'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className="text-xs font-semibold text-secondary">
                      Σύνολο στόλου:{' '}
                      <strong className="text-primary">
                        {formatCurrency(fleet.fleetTotalCost)}
                      </strong>{' '}
                      •{' '}
                      <strong className="text-primary">
                        {formatKm(fleet.fleetTotalDistanceKm)}
                      </strong>
                    </div>
                  </div>
                </section>

                {/* Comparative Table */}
                <section className="bg-card rounded-2xl border border-subtle overflow-hidden">
                  <div className="px-4 py-3 bg-petrol-soft border-b border-subtle flex items-center justify-between">
                    <h2 className="text-sm font-bold text-primary">
                      Συγκριτικός Πίνακας Στόλου
                    </h2>
                    <span className="text-[11px] font-semibold text-secondary">
                      {fleet.items.length} ενεργά οχήματα
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-subtle bg-elevated/70 text-[11px] text-muted">
                          <th className="py-2.5 px-3.5 font-semibold">Όχημα</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Συνολικό (€)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Καύσιμα</th>
                          <th className="py-2.5 px-3 font-semibold text-right">
                            Επισκ. / Δαπ.
                          </th>
                          <th className="py-2.5 px-3 font-semibold text-right">Απόσταση</th>
                          <th className="py-2.5 px-3 font-semibold text-right">L/100km</th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">€/km</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {fleet.items.map((row) => {
                          const isBestCostKm =
                            row.vehicle.id === fleet.bestCostPerKmVehicleId;
                          const isBestCons =
                            row.vehicle.id === fleet.bestConsumptionVehicleId;
                          return (
                            <tr key={row.vehicle.id} className="hover:bg-elevated/50">
                              <td className="py-3 px-3.5">
                                <div className="font-bold text-primary whitespace-nowrap">
                                  {row.vehicle.name}
                                </div>
                                <div className="text-[11px] text-muted whitespace-nowrap">
                                  {row.vehicle.brand} {row.vehicle.model}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-primary whitespace-nowrap">
                                {formatCurrency(row.totalCost)}
                              </td>
                              <td className="py-3 px-3 text-right font-medium text-[#F57C00] whitespace-nowrap">
                                {formatCurrency(row.fuelCost)}
                              </td>
                              <td className="py-3 px-3 text-right font-medium text-[#E53935] dark:text-[#ef9a9a] whitespace-nowrap">
                                {formatCurrency(row.otherCost)}
                              </td>
                              <td className="py-3 px-3 text-right font-medium text-secondary whitespace-nowrap">
                                {formatKm(row.distanceKm)}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <span
                                  className={`font-bold ${
                                    isBestCons
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-[#006978] dark:text-[#4dd0e1]'
                                  }`}
                                >
                                  {formatConsumption(row.avgConsumptionL100)}
                                </span>
                              </td>
                              <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                {row.costPerKm !== null ? (
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold ${
                                      isBestCostKm
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : 'text-primary'
                                    }`}
                                  >
                                    {isBestCostKm && <Award className="w-3.5 h-3.5" />}
                                    {formatNumber(row.costPerKm, 3)} €
                                  </span>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Fleet Charts (Light & Dark Mode SVG) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Chart 1: Stacked Cost per Vehicle */}
                  <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-primary">
                        Κόστος ανά όχημα (€)
                      </h3>
                      <div className="flex items-center gap-3 text-[11px] font-semibold">
                        <span className="inline-flex items-center gap-1 text-secondary">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#F57C00]" />
                          Καύσιμα
                        </span>
                        <span className="inline-flex items-center gap-1 text-secondary">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#E53935]" />
                          Επισκ./Δαπ.
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3 pt-1">
                      {fleet.items.map((row) => {
                        const fuelPct = (row.fuelCost / maxFleetCost) * 100;
                        const otherPct = (row.otherCost / maxFleetCost) * 100;
                        return (
                          <div key={row.vehicle.id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-primary truncate pr-2">
                                {row.vehicle.name}
                              </span>
                              <span className="font-bold text-primary shrink-0">
                                {formatCurrency(row.totalCost)}
                              </span>
                            </div>
                            <svg
                              role="img"
                              aria-label={`${row.vehicle.name}: ${formatCurrency(row.totalCost)}`}
                              viewBox="0 0 300 14"
                              className="w-full h-3.5 rounded-full overflow-hidden"
                            >
                              <rect
                                x="0"
                                y="0"
                                width="300"
                                height="14"
                                rx="7"
                                fill="var(--surface-elevated)"
                              />
                              {fuelPct > 0 && (
                                <rect
                                  x="0"
                                  y="0"
                                  width={Math.max(4, (fuelPct / 100) * 300)}
                                  height="14"
                                  rx="4"
                                  fill="#F57C00"
                                />
                              )}
                              {otherPct > 0 && (
                                <rect
                                  x={(fuelPct / 100) * 300}
                                  y="0"
                                  width={Math.max(4, (otherPct / 100) * 300)}
                                  height="14"
                                  rx="4"
                                  fill="#E53935"
                                />
                              )}
                            </svg>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Chart 2: Cost/km & Consumption Comparison */}
                  <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-primary">
                        Αποδοτικότητα (€/km & L/100km)
                      </h3>
                      <Droplets className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
                    </div>

                    <div className="space-y-3.5 pt-1">
                      {fleet.items.map((row) => {
                        const cpkPct = row.costPerKm
                          ? (row.costPerKm / maxFleetCostPerKm) * 100
                          : 0;
                        const consPct = row.avgConsumptionL100
                          ? (row.avgConsumptionL100 / maxFleetConsumption) * 100
                          : 0;
                        return (
                          <div key={row.vehicle.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-primary truncate pr-2">
                                {row.vehicle.name}
                              </span>
                              <span className="text-[11px] font-semibold text-secondary shrink-0">
                                {row.costPerKm !== null
                                  ? `${formatNumber(row.costPerKm, 3)} €/km`
                                  : '—'}{' '}
                                • {formatConsumption(row.avgConsumptionL100)}
                              </span>
                            </div>

                            <div className="space-y-1">
                              <svg
                                role="img"
                                aria-label={`Κόστος ανά χιλιόμετρο ${row.vehicle.name}`}
                                viewBox="0 0 300 9"
                                className="w-full h-2.5"
                              >
                                <rect
                                  x="0"
                                  y="0"
                                  width="300"
                                  height="9"
                                  rx="4.5"
                                  fill="var(--surface-elevated)"
                                />
                                {cpkPct > 0 && (
                                  <rect
                                    x="0"
                                    y="0"
                                    width={Math.max(6, (cpkPct / 100) * 300)}
                                    height="9"
                                    rx="4.5"
                                    fill={
                                      row.vehicle.id === fleet.bestCostPerKmVehicleId
                                        ? '#2E7D32'
                                        : '#006978'
                                    }
                                  />
                                )}
                              </svg>

                              <svg
                                role="img"
                                aria-label={`Κατανάλωση ${row.vehicle.name}`}
                                viewBox="0 0 300 9"
                                className="w-full h-2.5"
                              >
                                <rect
                                  x="0"
                                  y="0"
                                  width="300"
                                  height="9"
                                  rx="4.5"
                                  fill="var(--surface-elevated)"
                                />
                                {consPct > 0 && (
                                  <rect
                                    x="0"
                                    y="0"
                                    width={Math.max(6, (consPct / 100) * 300)}
                                    height="9"
                                    rx="4.5"
                                    fill="#F57C00"
                                  />
                                )}
                              </svg>
                            </div>
                          </div>
                        );
                      })}

                      <div className="flex items-center gap-4 text-[11px] text-muted pt-1">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2 rounded-sm bg-[#006978]" />
                          Κόστος €/km (πράσινο = χαμηλότερο)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2 rounded-sm bg-[#F57C00]" />
                          Κατανάλωση L/100km
                        </span>
                      </div>
                    </div>
                  </section>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Vehicle Sheet */}
      <VehicleFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingVehicle={editingVehicle}
        catalogs={catalogs}
        autoSyncEnabled={autoSyncEnabled}
      />

      {/* Transfer Records Sheet */}
      <TransferRecordsSheet
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        initialFromVehicleId={transferFromId}
        vehicles={allVehicles}
        fuelLogs={fuelLogs}
        entries={entries}
        reminders={reminders}
        autoSyncEnabled={autoSyncEnabled}
      />

      {/* Soft-Delete Confirmation Modal */}
      <SheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Διαγραφή οχήματος"
        subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.brand} ${deleteTarget.model})` : ''}
        maxWidthClass="md:max-w-md"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
            >
              Ακύρωση
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>{deleting ? 'Διαγραφή...' : 'Επιβεβαίωση διαγραφής'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                Συνδεδεμένες εγγραφές: {deleteLinkedStats.total}
              </div>
              <p className="mt-0.5 leading-snug">
                Αυτό το όχημα συνδέεται με <strong>{deleteLinkedStats.fuel}</strong>{' '}
                ανεφοδιασμούς, <strong>{deleteLinkedStats.entries}</strong> λοιπές
                καταχωρήσεις και <strong>{deleteLinkedStats.reminders}</strong> υπενθυμίσεις.
              </p>
            </div>
          </div>

          {deleteLinkedStats.total > 0 && (
            <>
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-elevated border border-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteLinked}
                  onChange={(e) => setDeleteLinked(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-red-600 shrink-0"
                />
                <span className="text-primary leading-snug">
                  Να διαγραφούν (soft-delete) και οι {deleteLinkedStats.total} συνδεδεμένες
                  εγγραφές ώστε να συγχρονιστούν καθαρά με το Google Sheets.
                </span>
              </label>

              {allVehicles.filter((x) => !x.deletedAt).length >= 2 && deleteTarget && (
                <button
                  type="button"
                  onClick={() => {
                    const id = deleteTarget.id;
                    setDeleteTarget(null);
                    setTransferFromId(id);
                    setTransferOpen(true);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-strong text-primary font-semibold hover:bg-elevated inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>Μεταφορά εγγραφών σε άλλο όχημα πρώτα</span>
                </button>
              )}
            </>
          )}
        </div>
      </SheetModal>
    </div>
  );
}
