import { useEffect, useId, useMemo, useState } from 'react';
import { addMonths, format } from 'date-fns';
import {
  AlertCircle,
  Bell,
  Calendar,
  FileText,
  Gauge,
  Repeat,
  Trash2,
} from 'lucide-react';
import type { ReminderTemplateKey, Vehicle } from '../types/models';
import {
  REMINDER_TEMPLATES,
  REMINDER_TEMPLATE_BY_KEY,
  toLocalDateInputString,
  type ReminderTargetMode,
} from '../lib/reminderMath';
import { formatKm, parseLocaleDecimal } from '../lib/format';
import { deleteReminder, saveReminder } from '../db/operations';
import { triggerBackgroundSync } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface ReminderFormSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  autoSyncEnabled: boolean;
}

const KM_QUICK_OFFSETS = [5000, 10000, 15000, 30000];
const MONTH_QUICK_OFFSETS = [
  { label: '+3 μήνες', months: 3 },
  { label: '+6 μήνες', months: 6 },
  { label: '+1 έτος', months: 12 },
  { label: '+2 έτη', months: 24 },
];

export function ReminderFormSheet({
  vehicles,
  activeVehicle,
  autoSyncEnabled,
}: ReminderFormSheetProps) {
  const {
    reminderSheetOpen,
    editingReminder,
    reminderInitialTemplate,
    closeReminderSheet,
    showToast,
  } = useAppStore();

  const formId = useId();
  const [vehicleId, setVehicleId] = useState('');
  const [templateKey, setTemplateKey] = useState<ReminderTemplateKey | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [targetMode, setTargetMode] = useState<ReminderTargetMode>('km');
  const [dueOdometerKm, setDueOdometerKm] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isRepeating, setIsRepeating] = useState(false);
  const [repeatEveryKm, setRepeatEveryKm] = useState('');
  const [repeatEveryMonths, setRepeatEveryMonths] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === vehicleId) ?? activeVehicle ?? vehicles[0] ?? null,
    [vehicles, vehicleId, activeVehicle]
  );

  const currentOdo = selectedVehicle?.currentOdometerKm ?? 0;

  const applyTemplate = (key: ReminderTemplateKey, baseOdo: number) => {
    const tpl = REMINDER_TEMPLATE_BY_KEY[key];
    if (!tpl) return;
    setTemplateKey(key);
    setTitle(tpl.title);
    setTargetMode(tpl.defaultMode);

    if (tpl.defaultKmOffset && (tpl.defaultMode === 'km' || tpl.defaultMode === 'both')) {
      const targetOdo = baseOdo > 0 ? Math.round(baseOdo + tpl.defaultKmOffset) : tpl.defaultKmOffset;
      setDueOdometerKm(String(targetOdo));
      setRepeatEveryKm(String(tpl.defaultKmOffset));
    } else {
      setDueOdometerKm('');
      setRepeatEveryKm('');
    }

    if (tpl.defaultMonthsOffset && (tpl.defaultMode === 'date' || tpl.defaultMode === 'both')) {
      setDueDate(format(addMonths(new Date(), tpl.defaultMonthsOffset), 'yyyy-MM-dd'));
      setRepeatEveryMonths(String(tpl.defaultMonthsOffset));
    } else {
      setDueDate('');
      setRepeatEveryMonths('');
    }

    setIsRepeating(tpl.defaultRepeat);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!reminderSheetOpen) return;
    setErrorMsg(null);

    if (editingReminder) {
      setVehicleId(editingReminder.vehicleId);
      setTemplateKey(editingReminder.templateKey);
      setTitle(editingReminder.title);

      const hasKm = typeof editingReminder.dueOdometerKm === 'number' && editingReminder.dueOdometerKm > 0;
      const hasDate = Boolean(editingReminder.dueDate);
      if (hasKm && hasDate) {
        setTargetMode('both');
      } else if (hasDate) {
        setTargetMode('date');
      } else {
        setTargetMode('km');
      }

      setDueOdometerKm(hasKm ? String(editingReminder.dueOdometerKm) : '');
      setDueDate(hasDate ? toLocalDateInputString(editingReminder.dueDate) : '');

      const hasRepKm =
        typeof editingReminder.repeatEveryKm === 'number' && editingReminder.repeatEveryKm > 0;
      const hasRepMonths =
        typeof editingReminder.repeatEveryMonths === 'number' &&
        editingReminder.repeatEveryMonths > 0;
      setIsRepeating(hasRepKm || hasRepMonths);
      setRepeatEveryKm(hasRepKm ? String(editingReminder.repeatEveryKm) : '');
      setRepeatEveryMonths(hasRepMonths ? String(editingReminder.repeatEveryMonths) : '');
      setNotes(editingReminder.notes ?? '');
      return;
    }

    const defaultVeh = activeVehicle ?? vehicles[0] ?? null;
    const defaultVehId = defaultVeh?.id ?? '';
    const defaultOdo = defaultVeh?.currentOdometerKm ?? 0;
    setVehicleId(defaultVehId);
    setNotes('');

    if (reminderInitialTemplate && REMINDER_TEMPLATE_BY_KEY[reminderInitialTemplate]) {
      applyTemplate(reminderInitialTemplate, defaultOdo);
    } else {
      setTemplateKey(undefined);
      setTitle('');
      setTargetMode('km');
      setDueOdometerKm(defaultOdo > 0 ? String(Math.round(defaultOdo + 10000)) : '');
      setDueDate('');
      setIsRepeating(false);
      setRepeatEveryKm('10000');
      setRepeatEveryMonths('12');
    }
  }, [reminderSheetOpen, editingReminder, reminderInitialTemplate, activeVehicle, vehicles]);

  const showKmTarget = targetMode === 'km' || targetMode === 'both';
  const showDateTarget = targetMode === 'date' || targetMode === 'both';

  const handleApplyKmOffset = (offset: number) => {
    const base = currentOdo > 0 ? currentOdo : 0;
    setDueOdometerKm(String(Math.round(base + offset)));
    if (isRepeating && !repeatEveryKm) {
      setRepeatEveryKm(String(offset));
    }
  };

  const handleApplyMonthOffset = (months: number) => {
    setDueDate(format(addMonths(new Date(), months), 'yyyy-MM-dd'));
    if (isRepeating && !repeatEveryMonths) {
      setRepeatEveryMonths(String(months));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!vehicleId) {
      setErrorMsg('Επιλέξτε όχημα.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Εισαγάγετε τίτλο υπενθύμισης.');
      return;
    }

    let parsedDueKm: number | undefined;
    if (showKmTarget) {
      const val = parseLocaleDecimal(dueOdometerKm);
      if (val === null || val <= 0) {
        setErrorMsg('Εισαγάγετε έγκυρο στόχο χιλιομετρητή (km).');
        return;
      }
      parsedDueKm = Math.round(val);
    }

    let parsedDueDate: string | undefined;
    if (showDateTarget) {
      if (!dueDate.trim()) {
        setErrorMsg('Επιλέξτε ημερομηνία στόχου.');
        return;
      }
      parsedDueDate = dueDate.trim();
    }

    if (!parsedDueKm && !parsedDueDate) {
      setErrorMsg('Ορίστε στόχο χιλιομέτρων, ημερομηνίας ή και τα δύο.');
      return;
    }

    let parsedRepKm: number | undefined;
    let parsedRepMonths: number | undefined;
    if (isRepeating) {
      if (showKmTarget && repeatEveryKm.trim()) {
        const rk = parseLocaleDecimal(repeatEveryKm);
        if (rk === null || rk <= 0) {
          setErrorMsg('Εισαγάγετε έγκυρα χιλιόμετρα επανάληψης.');
          return;
        }
        parsedRepKm = Math.round(rk);
      }
      if (showDateTarget && repeatEveryMonths.trim()) {
        const rm = parseLocaleDecimal(repeatEveryMonths);
        if (rm === null || rm <= 0) {
          setErrorMsg('Εισαγάγετε έγκυρους μήνες επανάληψης.');
          return;
        }
        parsedRepMonths = Math.round(rm);
      }
      if (!parsedRepKm && !parsedRepMonths) {
        setErrorMsg('Συμπληρώστε διάστημα επανάληψης (χλμ ή μήνες) ή απενεργοποιήστε την επανάληψη.');
        return;
      }
    }

    setSaving(true);
    try {
      await saveReminder({
        id: editingReminder?.id,
        vehicleId,
        title: title.trim(),
        templateKey,
        dueOdometerKm: parsedDueKm,
        dueDate: parsedDueDate,
        repeatEveryKm: parsedRepKm,
        repeatEveryMonths: parsedRepMonths,
        notes: notes.trim() || undefined,
      });

      showToast(
        editingReminder ? 'Η υπενθύμιση ενημερώθηκε.' : 'Η υπενθύμιση αποθηκεύτηκε.'
      );
      closeReminderSheet();

      if (autoSyncEnabled && navigator.onLine) {
        triggerBackgroundSync();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Σφάλμα αποθήκευσης υπενθύμισης.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingReminder) return;
    if (!window.confirm(`Να διαγραφεί η υπενθύμιση «${editingReminder.title}»;`)) return;
    await deleteReminder(editingReminder.id);
    showToast('Η υπενθύμιση διαγράφηκε.', 'info');
    closeReminderSheet();
    if (autoSyncEnabled && navigator.onLine) {
      triggerBackgroundSync();
    }
  };

  return (
    <SheetModal
      open={reminderSheetOpen}
      onClose={closeReminderSheet}
      title={editingReminder ? 'Επεξεργασία υπενθύμισης' : 'Νέα υπενθύμιση'}
      subtitle="Ορίστε στόχο ανά χιλιόμετρα, ημερομηνία ή και τα δύο"
      headerClassName="bg-[#5E35B1] dark:bg-[#4A2A8A] text-white"
      footer={
        <div className="flex items-center gap-2.5">
          {editingReminder && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Διαγραφή υπενθύμισης"
              className="w-11 h-11 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/20 shrink-0"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={closeReminderSheet}
            className="px-4 py-3 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="submit"
            form={formId}
            disabled={saving}
            className="flex-1 py-3 rounded-xl bg-[#5E35B1] hover:bg-[#512DA8] active:scale-[0.99] text-white font-bold text-sm shadow-sm disabled:opacity-60 transition-all"
          >
            {saving ? 'Αποθήκευση...' : editingReminder ? 'Ενημέρωση' : 'Αποθήκευση'}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Quick Templates */}
        <div>
          <div className="text-xs font-semibold text-secondary mb-2">Γρήγορα πρότυπα</div>
          <div className="grid grid-cols-3 gap-2">
            {REMINDER_TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              const selected = templateKey === tpl.key;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => applyTemplate(tpl.key, currentOdo)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all active:scale-[0.98] ${
                    selected
                      ? 'border-[#5E35B1] dark:border-[#b39ddb] bg-[#5E35B1]/12 dark:bg-[#5E35B1]/25 ring-1 ring-[#5E35B1]/30'
                      : 'border-subtle bg-elevated hover:border-strong'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: tpl.color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-primary truncate">
                    {tpl.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vehicle & Title */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">Όχημα</label>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#5E35B1]"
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
              <Bell className="w-3.5 h-3.5" />
              Τίτλος υπενθύμισης
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="π.χ. Αλλαγή λαδιών, ΚΤΕΟ..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-medium outline-none focus:border-[#5E35B1]"
            />
          </div>
        </div>

        {/* Target Mode Segmented Control */}
        <div>
          <div className="text-xs font-semibold text-secondary mb-1.5">Τύπος στόχου</div>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-elevated border border-subtle">
            {(
              [
                { mode: 'km', label: 'Χιλιόμετρα' },
                { mode: 'date', label: 'Ημερομηνία' },
                { mode: 'both', label: 'Και τα δύο' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.mode}
                type="button"
                onClick={() => setTargetMode(opt.mode)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
                  targetMode === opt.mode
                    ? 'bg-[#5E35B1] text-white shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Odometer Target */}
        {showKmTarget && (
          <div className="p-3.5 rounded-2xl bg-elevated border border-subtle space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
                <Gauge className="w-3.5 h-3.5 text-[#5E35B1] dark:text-[#b39ddb]" />
                Στόχος χιλιομετρητή (km)
              </label>
              {currentOdo > 0 && (
                <span className="text-[11px] text-muted">
                  Τρέχων: <strong className="text-secondary">{formatKm(currentOdo)}</strong>
                </span>
              )}
            </div>

            <input
              type="text"
              inputMode="numeric"
              value={dueOdometerKm}
              onChange={(e) => setDueOdometerKm(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={currentOdo > 0 ? String(Math.round(currentOdo + 10000)) : 'π.χ. 55000'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-card text-primary text-sm font-bold outline-none focus:border-[#5E35B1]"
            />

            <div className="flex flex-wrap gap-1.5">
              {KM_QUICK_OFFSETS.map((off) => (
                <button
                  key={off}
                  type="button"
                  onClick={() => handleApplyKmOffset(off)}
                  className="px-2.5 py-1 rounded-lg bg-card border border-subtle hover:border-[#5E35B1] text-[11px] font-semibold text-secondary hover:text-primary transition-colors"
                >
                  +{(off / 1000).toFixed(0)}.000 χλμ
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Date Target */}
        {showDateTarget && (
          <div className="p-3.5 rounded-2xl bg-elevated border border-subtle space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
              <Calendar className="w-3.5 h-3.5 text-[#5E35B1] dark:text-[#b39ddb]" />
              Ημερομηνία στόχου
            </label>

            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-card text-primary text-sm font-semibold outline-none focus:border-[#5E35B1]"
            />

            <div className="flex flex-wrap gap-1.5">
              {MONTH_QUICK_OFFSETS.map((off) => (
                <button
                  key={off.months}
                  type="button"
                  onClick={() => handleApplyMonthOffset(off.months)}
                  className="px-2.5 py-1 rounded-lg bg-card border border-subtle hover:border-[#5E35B1] text-[11px] font-semibold text-secondary hover:text-primary transition-colors"
                >
                  {off.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Repeat Settings */}
        <div className="p-3.5 rounded-2xl border border-subtle bg-elevated space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Repeat className="w-4 h-4 text-[#5E35B1] dark:text-[#b39ddb] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-primary">
                  Επαναλαμβανόμενη υπενθύμιση
                </div>
                <div className="text-xs text-muted mt-0.5">
                  Κατά την ολοκλήρωση μεταφέρεται αυτόματα στον επόμενο στόχο
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isRepeating}
              aria-label="Επαναλαμβανόμενη υπενθύμιση"
              onClick={() => setIsRepeating((prev) => !prev)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                isRepeating ? 'bg-[#5E35B1]' : 'bg-slate-400/50 dark:bg-slate-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  isRepeating ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {isRepeating && (
            <div
              className={`grid gap-3 pt-1 ${
                showKmTarget && showDateTarget ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {showKmTarget && (
                <div>
                  <label className="block text-[11px] font-semibold text-secondary mb-1">
                    Επανάληψη κάθε (χλμ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={repeatEveryKm}
                    onChange={(e) => setRepeatEveryKm(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="π.χ. 10000"
                    className="w-full px-3 py-2 rounded-xl border border-subtle bg-card text-primary text-sm font-semibold outline-none focus:border-[#5E35B1]"
                  />
                </div>
              )}

              {showDateTarget && (
                <div>
                  <label className="block text-[11px] font-semibold text-secondary mb-1">
                    Επανάληψη κάθε (μήνες)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={repeatEveryMonths}
                    onChange={(e) => setRepeatEveryMonths(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="π.χ. 12"
                    className="w-full px-3 py-2 rounded-xl border border-subtle bg-card text-primary text-sm font-semibold outline-none focus:border-[#5E35B1]"
                  />
                </div>
              )}
            </div>
          )}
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
            placeholder="π.χ. τύπος λαδιού 5W-30, συνεργείο, ασφαλιστική..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#5E35B1] resize-none"
          />
        </div>
      </form>
    </SheetModal>
  );
}
