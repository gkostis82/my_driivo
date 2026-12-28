import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudUpload,
  Gauge,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Reminder, Vehicle } from '../types/models';
import {
  REMINDER_TEMPLATES,
  REMINDER_TEMPLATE_BY_KEY,
  sortActiveReminders,
  type EvaluatedReminder,
} from '../lib/reminderMath';
import { formatDateShort, formatKm, formatNumber } from '../lib/format';
import { completeReminder, deleteReminder, reopenReminder } from '../db/operations';
import { isDemoRecord } from '../db/seed';
import { triggerBackgroundSync } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';

interface RemindersPageProps {
  activeVehicle: Vehicle | null;
  reminders: Reminder[];
  autoSyncEnabled: boolean;
}

function formatRepeatLabel(r: Reminder): string | null {
  const parts: string[] = [];
  if (r.repeatEveryKm && r.repeatEveryKm > 0) {
    parts.push(`κάθε ${formatKm(r.repeatEveryKm)}`);
  }
  if (r.repeatEveryMonths && r.repeatEveryMonths > 0) {
    parts.push(
      r.repeatEveryMonths === 1
        ? 'κάθε μήνα'
        : r.repeatEveryMonths === 12
          ? 'κάθε 1 έτος'
          : r.repeatEveryMonths === 24
            ? 'κάθε 2 έτη'
            : `κάθε ${r.repeatEveryMonths} μήνες`
    );
  }
  return parts.length > 0 ? parts.join(' ή ') : null;
}

export function RemindersPage({
  activeVehicle,
  reminders,
  autoSyncEnabled,
}: RemindersPageProps) {
  const { openNewReminder, openEditReminder, showToast } = useAppStore();
  const [showCompleted, setShowCompleted] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const currentOdo = activeVehicle?.currentOdometerKm ?? 0;

  const activeEvaluated = useMemo(
    () => sortActiveReminders(reminders, currentOdo),
    [reminders, currentOdo]
  );

  const completedReminders = useMemo(
    () =>
      reminders
        .filter((r) => !r.deletedAt && r.isCompleted)
        .sort((a, b) =>
          (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt)
        ),
    [reminders]
  );

  const overdueCount = useMemo(
    () => activeEvaluated.filter((e) => e.isOverdue).length,
    [activeEvaluated]
  );

  const soonCount = useMemo(
    () => activeEvaluated.filter((e) => e.isSoon).length,
    [activeEvaluated]
  );

  const handleComplete = async (ev: EvaluatedReminder) => {
    setBusyId(ev.reminder.id);
    try {
      const res = await completeReminder(ev.reminder.id, currentOdo);
      if (!res) return;

      if (res.rescheduled) {
        const nextParts: string[] = [];
        if (res.reminder.dueOdometerKm) {
          nextParts.push(formatKm(res.reminder.dueOdometerKm));
        }
        if (res.reminder.dueDate) {
          nextParts.push(formatDateShort(res.reminder.dueDate));
        }
        showToast(
          `Ολοκληρώθηκε! Επόμενος στόχος: ${nextParts.join(' • ') || 'ενημερώθηκε'}.`
        );
      } else {
        showToast(`Η υπενθύμιση «${ev.reminder.title}» ολοκληρώθηκε.`);
      }

      if (autoSyncEnabled && navigator.onLine) {
        triggerBackgroundSync();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleReopen = async (rem: Reminder) => {
    setBusyId(rem.id);
    try {
      await reopenReminder(rem.id);
      showToast(`Η υπενθύμιση «${rem.title}» επαναφέρθηκε στις ενεργές.`, 'info');
      if (autoSyncEnabled && navigator.onLine) {
        triggerBackgroundSync();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rem: Reminder) => {
    if (!window.confirm(`Να διαγραφεί η υπενθύμιση «${rem.title}»;`)) return;
    setBusyId(rem.id);
    try {
      await deleteReminder(rem.id);
      showToast('Η υπενθύμιση διαγράφηκε.', 'info');
      if (autoSyncEnabled && navigator.onLine) {
        triggerBackgroundSync();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-28 lg:pb-12">
      {/* Drivvo Purple Header */}
      <div
        className="px-4 sm:px-5 pt-5 pb-5 text-white shadow-sm"
        style={{ backgroundColor: 'var(--brand-purple)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Bell className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold leading-tight">Υπενθυμίσεις</h1>
              <p className="text-xs text-white/80 mt-0.5 truncate">
                {activeVehicle
                  ? `${activeVehicle.name} • ${formatKm(currentOdo)}`
                  : 'Δεν έχει επιλεγεί όχημα'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!activeVehicle}
            onClick={() => openNewReminder(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white text-[#5E35B1] font-bold text-xs sm:text-sm shadow-sm hover:bg-white/95 active:scale-95 disabled:opacity-50 transition-all shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>Νέα υπενθύμιση</span>
          </button>
        </div>

        {/* Status Summary Strip */}
        <div className="grid grid-cols-3 gap-2 mt-4">
          <div
            className={`rounded-xl px-3 py-2 border ${
              overdueCount > 0
                ? 'bg-red-500/25 border-red-300/40'
                : 'bg-white/10 border-white/15'
            }`}
          >
            <div className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
              Εκπρόθεσμες
            </div>
            <div className="text-lg font-bold leading-tight mt-0.5">{overdueCount}</div>
          </div>
          <div className="rounded-xl px-3 py-2 bg-white/10 border border-white/15">
            <div className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
              Προσεχώς
            </div>
            <div className="text-lg font-bold leading-tight mt-0.5">{soonCount}</div>
          </div>
          <div className="rounded-xl px-3 py-2 bg-white/10 border border-white/15">
            <div className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
              Ενεργές
            </div>
            <div className="text-lg font-bold leading-tight mt-0.5">
              {activeEvaluated.length}
            </div>
          </div>
        </div>
      </div>

      <div className="px-3.5 sm:px-5 pt-4 space-y-5">
        {/* Quick Templates Strip */}
        <section aria-label="Έτοιμα πρότυπα υπενθυμίσεων" className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
              Γρήγορη προσθήκη από πρότυπο
            </h2>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 lg:grid-cols-6 pb-0.5">
            {REMINDER_TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  disabled={!activeVehicle}
                  onClick={() => openNewReminder(tpl.key)}
                  className="shrink-0 sm:shrink flex items-center sm:flex-col sm:justify-center gap-2 sm:gap-1.5 px-3 py-2.5 sm:py-3 rounded-2xl bg-card border border-subtle hover:border-[#5E35B1]/50 active:scale-[0.98] disabled:opacity-50 transition-all text-left sm:text-center"
                >
                  <span
                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs"
                    style={{ backgroundColor: tpl.color }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-semibold text-primary whitespace-nowrap">
                    {tpl.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Reminders List */}
        <section aria-label="Ενεργές υπενθυμίσεις" className="space-y-3">
          {!activeVehicle ? (
            <div className="bg-card rounded-3xl border border-subtle p-8 text-center">
              <p className="text-sm text-secondary">
                Επιλέξτε ή δημιουργήστε ένα όχημα για να διαχειριστείτε τις υπενθυμίσεις του.
              </p>
            </div>
          ) : activeEvaluated.length === 0 ? (
            <div className="bg-card rounded-3xl border border-subtle p-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-[#5E35B1]/15 text-[#5E35B1] dark:text-[#b39ddb] flex items-center justify-center mx-auto mb-4">
                <Bell className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-primary">Καμία ενεργή υπενθύμιση</h3>
              <p className="text-sm text-secondary mt-1.5 max-w-sm mx-auto">
                Προσθέστε υπενθυμίσεις για αλλαγή λαδιών, τακτικό σέρβις, ασφάλεια ή ΚΤΕΟ ώστε να μη χάνετε καμία προθεσμία.
              </p>
              <button
                type="button"
                onClick={() => openNewReminder(null)}
                className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#5E35B1] hover:bg-[#512DA8] text-white font-semibold text-sm active:scale-95 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Νέα υπενθύμιση</span>
              </button>
            </div>
          ) : (
            activeEvaluated.map((ev) => {
              const { reminder, kmRemaining, daysRemaining, isOverdue, isSoon, isRepeating } = ev;
              const tpl = reminder.templateKey
                ? REMINDER_TEMPLATE_BY_KEY[reminder.templateKey]
                : null;
              const Icon = tpl?.icon ?? Bell;
              const repeatLabel = formatRepeatLabel(reminder);
              const isBusy = busyId === reminder.id;
              const isDemo = isDemoRecord(reminder);

              return (
                <article
                  key={reminder.id}
                  className={`bg-card rounded-2xl border overflow-hidden transition-all ${
                    isOverdue
                      ? 'border-red-500/60 ring-1 ring-red-500/20'
                      : isSoon
                        ? 'border-amber-500/45'
                        : 'border-subtle'
                  }`}
                >
                  {/* Overdue Red Alert Banner */}
                  {isOverdue && (
                    <div className="px-4 py-2 bg-red-600 text-white text-xs font-bold flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          ΕΚΠΡΟΘΕΣΜΗ
                          {ev.isKmOverdue && kmRemaining !== null
                            ? ` • Καθυστέρηση ${formatKm(Math.abs(kmRemaining))}`
                            : ''}
                          {ev.isDateOverdue && daysRemaining !== null
                            ? ` • Καθυστέρηση ${Math.abs(daysRemaining)} ${
                                Math.abs(daysRemaining) === 1 ? 'ημέρα' : 'ημέρες'
                              }`
                            : ''}
                        </span>
                      </span>
                    </div>
                  )}

                  <div className="p-4 space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-xs"
                          style={{
                            backgroundColor: isOverdue
                              ? '#E53935'
                              : tpl?.color ?? '#5E35B1',
                          }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <h3 className="text-[15px] font-bold text-primary leading-snug">
                              {reminder.title}
                            </h3>
                            {isDemo && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                                DEMO
                              </span>
                            )}
                            {reminder.syncStatus === 'pending' && !isDemo && (
                              <span
                                title="Αναμένει συγχρονισμό με Google Sheets"
                                className="text-amber-600 dark:text-amber-400"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>

                          {repeatLabel && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5E35B1] dark:text-[#b39ddb] mt-0.5">
                              <Repeat className="w-3 h-3" />
                              <span>Επανάληψη {repeatLabel}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Status Pill (when not overdue, since overdue already has top banner) */}
                      {!isOverdue && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                            isSoon
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-[#5E35B1]/12 text-[#5E35B1] dark:text-[#b39ddb]'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          <span>{isSoon ? 'Προσεχώς' : 'Ενεργή'}</span>
                        </span>
                      )}
                    </div>

                    {/* Targets Details (Km & Date) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {reminder.dueOdometerKm !== undefined && kmRemaining !== null && (
                        <div
                          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                            ev.isKmOverdue
                              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                              : 'bg-elevated border-subtle text-secondary'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Gauge className="w-3.5 h-3.5 shrink-0" />
                            {ev.isKmOverdue
                              ? `Καθυστέρηση ${formatKm(Math.abs(kmRemaining))}`
                              : kmRemaining === 0
                                ? 'Στον στόχο τώρα'
                                : `Σε ${formatKm(kmRemaining)}`}
                          </span>
                          <span className="text-[11px] opacity-80 shrink-0">
                            στα {formatNumber(reminder.dueOdometerKm, 0)}
                          </span>
                        </div>
                      )}

                      {reminder.dueDate && daysRemaining !== null && (
                        <div
                          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                            ev.isDateOverdue
                              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                              : 'bg-elevated border-subtle text-secondary'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            {ev.isDateOverdue
                              ? `Καθυστέρηση ${Math.abs(daysRemaining)} ημ.`
                              : daysRemaining === 0
                                ? 'Σήμερα'
                                : daysRemaining === 1
                                  ? 'Αύριο'
                                  : `Σε ${daysRemaining} ημέρες`}
                          </span>
                          <span className="text-[11px] opacity-80 shrink-0">
                            {formatDateShort(reminder.dueDate)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Progress Bar */}
                    {ev.progressPct !== null && (
                      <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${ev.progressPct}%`,
                            backgroundColor: isOverdue
                              ? '#E53935'
                              : isSoon
                                ? '#F57C00'
                                : '#5E35B1',
                          }}
                        />
                      </div>
                    )}

                    {/* Notes & Last Completed Info */}
                    {(reminder.notes || reminder.completedAt) && (
                      <div className="space-y-1 text-xs text-muted">
                        {reminder.notes && (
                          <p className="italic text-secondary">«{reminder.notes}»</p>
                        )}
                        {reminder.completedAt && (
                          <p className="text-[11px]">
                            Τελευταία ολοκλήρωση: {formatDateShort(reminder.completedAt)}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="pt-2 border-t border-subtle flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleComplete(ev)}
                        className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-all"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {isRepeating ? 'Ολοκλήρωση & επόμενο' : 'Ολοκλήρωση'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditReminder(reminder)}
                        aria-label={`Επεξεργασία ${reminder.title}`}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-subtle bg-elevated hover:border-strong text-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Pencil className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Επεξεργασία</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(reminder)}
                        aria-label={`Διαγραφή ${reminder.title}`}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/8 hover:bg-red-500/16 text-red-600 dark:text-red-400 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Διαγραφή</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Completed Reminders Collapsible Section */}
        {completedReminders.length > 0 && (
          <section aria-label="Ολοκληρωμένες υπενθυμίσεις" className="space-y-2.5">
            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl bg-card border border-subtle text-sm font-semibold text-secondary hover:text-primary transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Ολοκληρωμένες ({completedReminders.length})</span>
              </span>
              {showCompleted ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showCompleted && (
              <div className="space-y-2">
                {completedReminders.map((rem) => {
                  const isBusy = busyId === rem.id;
                  return (
                    <div
                      key={rem.id}
                      className="bg-card rounded-2xl border border-subtle p-3.5 flex items-center justify-between gap-3 opacity-85"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-primary line-through decoration-muted truncate">
                          {rem.title}
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          {rem.completedAt
                            ? `Ολοκληρώθηκε στις ${formatDateShort(rem.completedAt)}`
                            : 'Ολοκληρωμένη'}
                          {rem.dueOdometerKm ? ` • Στόχος: ${formatKm(rem.dueOdometerKm)}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReopen(rem)}
                          title="Επαναφορά στις ενεργές"
                          className="w-9 h-9 rounded-xl border border-subtle bg-elevated hover:border-strong text-secondary hover:text-primary flex items-center justify-center transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(rem)}
                          title="Διαγραφή"
                          className="w-9 h-9 rounded-xl border border-red-500/30 bg-red-500/8 hover:bg-red-500/16 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
