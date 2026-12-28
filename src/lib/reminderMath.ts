import { addMonths, differenceInCalendarDays, format, parseISO } from 'date-fns';
import {
  CircleDot,
  Droplets,
  FileCheck2,
  Landmark,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { Reminder, ReminderTemplateKey } from '../types/models';

export type ReminderTargetMode = 'km' | 'date' | 'both';

export interface ReminderTemplateDef {
  key: ReminderTemplateKey;
  title: string;
  shortLabel: string;
  description: string;
  color: string;
  icon: LucideIcon;
  defaultMode: ReminderTargetMode;
  defaultKmOffset?: number;
  defaultMonthsOffset?: number;
  defaultRepeat: boolean;
}

export const REMINDER_TEMPLATES: ReminderTemplateDef[] = [
  {
    key: 'oil_change',
    title: 'Αλλαγή λαδιών',
    shortLabel: 'Λάδια',
    description: 'Λάδι κινητήρα & φίλτρο λαδιού',
    color: '#F57C00',
    icon: Droplets,
    defaultMode: 'both',
    defaultKmOffset: 10000,
    defaultMonthsOffset: 12,
    defaultRepeat: true,
  },
  {
    key: 'service',
    title: 'Τακτικό σέρβις',
    shortLabel: 'Σέρβις',
    description: 'Περιοδικός έλεγχος & φίλτρα',
    color: '#6D4C41',
    icon: Wrench,
    defaultMode: 'both',
    defaultKmOffset: 15000,
    defaultMonthsOffset: 12,
    defaultRepeat: true,
  },
  {
    key: 'tires',
    title: 'Ελαστικά',
    shortLabel: 'Ελαστικά',
    description: 'Αλλαγή, ζυγοστάθμιση ή έλεγχος πέλματος',
    color: '#546E7A',
    icon: CircleDot,
    defaultMode: 'km',
    defaultKmOffset: 40000,
    defaultRepeat: true,
  },
  {
    key: 'insurance',
    title: 'Ασφάλεια οχήματος',
    shortLabel: 'Ασφάλεια',
    description: 'Ανανέωση ασφαλιστηρίου συμβολαίου',
    color: '#1E88E5',
    icon: ShieldCheck,
    defaultMode: 'date',
    defaultMonthsOffset: 6,
    defaultRepeat: true,
  },
  {
    key: 'road_tax',
    title: 'Τέλη κυκλοφορίας',
    shortLabel: 'Τέλη',
    description: 'Ετήσια πληρωμή τελών κυκλοφορίας',
    color: '#00897B',
    icon: Landmark,
    defaultMode: 'date',
    defaultMonthsOffset: 12,
    defaultRepeat: true,
  },
  {
    key: 'kteo',
    title: 'Έλεγχος ΚΤΕΟ',
    shortLabel: 'ΚΤΕΟ',
    description: 'Τεχνικός έλεγχος & κάρτα καυσαερίων',
    color: '#8E24AA',
    icon: FileCheck2,
    defaultMode: 'date',
    defaultMonthsOffset: 24,
    defaultRepeat: true,
  },
];

export const REMINDER_TEMPLATE_BY_KEY: Record<ReminderTemplateKey, ReminderTemplateDef> =
  REMINDER_TEMPLATES.reduce(
    (acc, tpl) => {
      acc[tpl.key] = tpl;
      return acc;
    },
    {} as Record<ReminderTemplateKey, ReminderTemplateDef>
  );

export interface EvaluatedReminder {
  reminder: Reminder;
  kmRemaining: number | null;
  daysRemaining: number | null;
  isKmOverdue: boolean;
  isDateOverdue: boolean;
  isOverdue: boolean;
  isDueTodayOrNow: boolean;
  isSoon: boolean;
  isRepeating: boolean;
  progressPct: number | null;
  /** Lower values are more urgent (negative = overdue, smaller positive = sooner). */
  urgencyScore: number;
}

const ASSUMED_KM_PER_DAY = 40;
const SOON_KM_THRESHOLD = 500;
const SOON_DAYS_THRESHOLD = 14;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function toLocalDateInputString(dateOrIso?: Date | string): string {
  if (!dateOrIso) return '';
  if (typeof dateOrIso === 'string') {
    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)) return dateOrIso;
    const parsed = parseISO(dateOrIso);
    if (Number.isNaN(parsed.getTime())) return '';
    return format(parsed, 'yyyy-MM-dd');
  }
  if (Number.isNaN(dateOrIso.getTime())) return '';
  return format(dateOrIso, 'yyyy-MM-dd');
}

export function evaluateReminder(
  reminder: Reminder,
  currentOdometerKm: number,
  now: Date = new Date()
): EvaluatedReminder {
  const hasKmTarget =
    typeof reminder.dueOdometerKm === 'number' && Number.isFinite(reminder.dueOdometerKm);
  const kmRemaining = hasKmTarget
    ? Math.round(reminder.dueOdometerKm! - currentOdometerKm)
    : null;

  let daysRemaining: number | null = null;
  if (reminder.dueDate) {
    const parsed = parseISO(reminder.dueDate);
    if (!Number.isNaN(parsed.getTime())) {
      daysRemaining = differenceInCalendarDays(parsed, now);
    }
  }

  const isKmOverdue = kmRemaining !== null && kmRemaining < 0;
  const isDateOverdue = daysRemaining !== null && daysRemaining < 0;
  const isOverdue = !reminder.isCompleted && (isKmOverdue || isDateOverdue);
  const isDueTodayOrNow =
    !reminder.isCompleted &&
    !isOverdue &&
    ((kmRemaining !== null && kmRemaining === 0) ||
      (daysRemaining !== null && daysRemaining === 0));

  const isSoon =
    !reminder.isCompleted &&
    !isOverdue &&
    ((kmRemaining !== null && kmRemaining <= SOON_KM_THRESHOLD) ||
      (daysRemaining !== null && daysRemaining <= SOON_DAYS_THRESHOLD));

  const isRepeating = Boolean(
    (reminder.repeatEveryKm && reminder.repeatEveryKm > 0) ||
      (reminder.repeatEveryMonths && reminder.repeatEveryMonths > 0)
  );

  // Normalized urgency score in approximate "days until due"
  const scores: number[] = [];
  if (daysRemaining !== null) {
    scores.push(daysRemaining);
  }
  if (kmRemaining !== null) {
    scores.push(kmRemaining / ASSUMED_KM_PER_DAY);
  }
  const urgencyScore = scores.length > 0 ? Math.min(...scores) : Number.POSITIVE_INFINITY;

  // Progress bar percentage (0..100)
  let progressPct: number | null = null;
  if (isOverdue || isDueTodayOrNow) {
    progressPct = 100;
  } else {
    const pctCandidates: number[] = [];
    if (kmRemaining !== null) {
      const spanKm =
        reminder.repeatEveryKm && reminder.repeatEveryKm > 0
          ? reminder.repeatEveryKm
          : Math.max(5000, kmRemaining * 2);
      pctCandidates.push(clamp(Math.round(((spanKm - kmRemaining) / spanKm) * 100), 4, 99));
    }
    if (daysRemaining !== null) {
      const spanDays =
        reminder.repeatEveryMonths && reminder.repeatEveryMonths > 0
          ? reminder.repeatEveryMonths * 30
          : Math.max(90, daysRemaining * 2);
      pctCandidates.push(clamp(Math.round(((spanDays - daysRemaining) / spanDays) * 100), 4, 99));
    }
    if (pctCandidates.length > 0) {
      progressPct = Math.max(...pctCandidates);
    }
  }

  return {
    reminder,
    kmRemaining,
    daysRemaining,
    isKmOverdue,
    isDateOverdue,
    isOverdue,
    isDueTodayOrNow,
    isSoon,
    isRepeating,
    progressPct,
    urgencyScore,
  };
}

/**
 * Returns active (non-deleted, non-completed) reminders sorted with overdue
 * items first (most overdue first), followed by upcoming items (soonest first).
 */
export function sortActiveReminders(
  reminders: Reminder[],
  currentOdometerKm: number,
  now: Date = new Date()
): EvaluatedReminder[] {
  return reminders
    .filter((r) => !r.deletedAt && !r.isCompleted)
    .map((r) => evaluateReminder(r, currentOdometerKm, now))
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.urgencyScore !== b.urgencyScore) return a.urgencyScore - b.urgencyScore;
      return a.reminder.title.localeCompare(b.reminder.title, 'el');
    });
}

export function countOverdueReminders(
  reminders: Reminder[],
  currentOdometerKm: number,
  now: Date = new Date()
): number {
  let count = 0;
  for (const r of reminders) {
    if (r.deletedAt || r.isCompleted) continue;
    if (evaluateReminder(r, currentOdometerKm, now).isOverdue) {
      count++;
    }
  }
  return count;
}

/**
 * Computes the next persisted Reminder state when the user clicks "Ολοκλήρωση":
 * - Non-repeating: marks `isCompleted: true` and records `completedAt`.
 * - Repeating: keeps `isCompleted: false`, records `completedAt` as last completion
 *   timestamp, and advances `dueOdometerKm` (from current vehicle odometer + repeatEveryKm)
 *   and/or `dueDate` (from `now` + repeatEveryMonths).
 */
export function computeCompletedReminderState(
  reminder: Reminder,
  currentOdometerKm: number,
  now: Date = new Date()
): { next: Reminder; rescheduled: boolean } {
  const nowIso = now.toISOString();
  const repeatKm =
    typeof reminder.repeatEveryKm === 'number' && reminder.repeatEveryKm > 0
      ? Math.round(reminder.repeatEveryKm)
      : 0;
  const repeatMonths =
    typeof reminder.repeatEveryMonths === 'number' && reminder.repeatEveryMonths > 0
      ? Math.round(reminder.repeatEveryMonths)
      : 0;

  const isRepeating = repeatKm > 0 || repeatMonths > 0;

  if (!isRepeating) {
    return {
      rescheduled: false,
      next: {
        ...reminder,
        isCompleted: true,
        completedAt: nowIso,
        updatedAt: nowIso,
        syncStatus: 'pending',
        isDemo: false,
      },
    };
  }

  let nextDueOdometerKm = reminder.dueOdometerKm;
  if (repeatKm > 0) {
    const baseOdo =
      Number.isFinite(currentOdometerKm) && currentOdometerKm > 0
        ? currentOdometerKm
        : reminder.dueOdometerKm ?? 0;
    nextDueOdometerKm = Math.round(baseOdo + repeatKm);
  } else if (
    nextDueOdometerKm !== undefined &&
    Number.isFinite(currentOdometerKm) &&
    currentOdometerKm > nextDueOdometerKm
  ) {
    // Non-repeating km target already passed on a date-repeating reminder -> clear so it doesn't stay overdue
    nextDueOdometerKm = undefined;
  }

  let nextDueDate = reminder.dueDate;
  if (repeatMonths > 0) {
    nextDueDate = format(addMonths(now, repeatMonths), 'yyyy-MM-dd');
  } else if (nextDueDate) {
    const parsed = parseISO(nextDueDate);
    if (!Number.isNaN(parsed.getTime()) && differenceInCalendarDays(parsed, now) < 0) {
      // Non-repeating date target already passed on a km-repeating reminder -> clear so it doesn't stay overdue
      nextDueDate = undefined;
    }
  }

  return {
    rescheduled: true,
    next: {
      ...reminder,
      dueOdometerKm: nextDueOdometerKm,
      dueDate: nextDueDate,
      isCompleted: false,
      completedAt: nowIso,
      updatedAt: nowIso,
      syncStatus: 'pending',
      isDemo: false,
    },
  };
}
