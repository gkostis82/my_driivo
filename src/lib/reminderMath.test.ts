import { describe, expect, it } from 'vitest';
import type { Reminder } from '../types/models';
import {
  computeCompletedReminderState,
  countOverdueReminders,
  evaluateReminder,
  REMINDER_TEMPLATES,
  sortActiveReminders,
} from './reminderMath';

function makeReminder(overrides: Partial<Reminder>): Reminder {
  return {
    id: overrides.id ?? 'rem_1',
    vehicleId: overrides.vehicleId ?? 'veh_1',
    title: overrides.title ?? 'Αλλαγή λαδιών',
    templateKey: overrides.templateKey,
    dueOdometerKm: overrides.dueOdometerKm,
    dueDate: overrides.dueDate,
    repeatEveryKm: overrides.repeatEveryKm,
    repeatEveryMonths: overrides.repeatEveryMonths,
    isCompleted: overrides.isCompleted ?? false,
    completedAt: overrides.completedAt ?? null,
    notes: overrides.notes,
    updatedAt: overrides.updatedAt ?? '2026-12-01T10:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
    syncStatus: overrides.syncStatus ?? 'synced',
    isDemo: overrides.isDemo,
  };
}

describe('evaluateReminder & sortActiveReminders', () => {
  const now = new Date('2026-12-28T12:00:00.000Z');

  it('detects km-overdue, date-overdue, and upcoming reminders accurately', () => {
    const kmOverdue = evaluateReminder(
      makeReminder({ id: 'r1', dueOdometerKm: 45000 }),
      45600,
      now
    );
    expect(kmOverdue.isOverdue).toBe(true);
    expect(kmOverdue.isKmOverdue).toBe(true);
    expect(kmOverdue.kmRemaining).toBe(-600);

    const dateOverdue = evaluateReminder(
      makeReminder({ id: 'r2', dueDate: '2026-12-20' }),
      45600,
      now
    );
    expect(dateOverdue.isOverdue).toBe(true);
    expect(dateOverdue.isDateOverdue).toBe(true);
    expect(dateOverdue.daysRemaining).toBe(-8);

    const upcoming = evaluateReminder(
      makeReminder({ id: 'r3', dueOdometerKm: 47000, dueDate: '2027-02-01' }),
      45600,
      now
    );
    expect(upcoming.isOverdue).toBe(false);
    expect(upcoming.kmRemaining).toBe(1400);
    expect(upcoming.daysRemaining).toBeGreaterThan(30);
  });

  it('sorts overdue reminders first, then upcoming reminders by urgency, ignoring deleted/completed', () => {
    const reminders = [
      makeReminder({ id: 'upcoming_far', title: 'Ελαστικά', dueOdometerKm: 65000 }),
      makeReminder({ id: 'upcoming_soon', title: 'Ασφάλεια', dueDate: '2027-01-05' }),
      makeReminder({ id: 'overdue_mild', title: 'ΚΤΕΟ', dueDate: '2026-12-25' }),
      makeReminder({ id: 'overdue_severe', title: 'Λάδια', dueOdometerKm: 44000 }),
      makeReminder({ id: 'completed', title: 'Παλιό', dueDate: '2026-01-01', isCompleted: true }),
      makeReminder({
        id: 'deleted',
        title: 'Διαγραμμένο',
        dueDate: '2026-01-01',
        deletedAt: '2026-12-01T00:00:00.000Z',
      }),
    ];

    const sorted = sortActiveReminders(reminders, 45600, now);
    expect(sorted.map((s) => s.reminder.id)).toEqual([
      'overdue_severe',
      'overdue_mild',
      'upcoming_soon',
      'upcoming_far',
    ]);
    expect(countOverdueReminders(reminders, 45600, now)).toBe(2);
  });

  it('provides all 6 quick templates', () => {
    expect(REMINDER_TEMPLATES.map((t) => t.key)).toEqual([
      'oil_change',
      'service',
      'tires',
      'insurance',
      'road_tax',
      'kteo',
    ]);
  });
});

describe('computeCompletedReminderState', () => {
  const now = new Date('2026-12-28T12:00:00.000Z');

  it('marks non-repeating reminder as completed with pending sync', () => {
    const rem = makeReminder({
      id: 'rem_once',
      dueOdometerKm: 45000,
      isCompleted: false,
      syncStatus: 'synced',
    });

    const { next, rescheduled } = computeCompletedReminderState(rem, 45500, now);
    expect(rescheduled).toBe(false);
    expect(next.isCompleted).toBe(true);
    expect(next.completedAt).toBe(now.toISOString());
    expect(next.syncStatus).toBe('pending');
  });

  it('reschedules repeating km reminder based on current vehicle odometer + repeatEveryKm', () => {
    const rem = makeReminder({
      id: 'rem_oil',
      dueOdometerKm: 45000,
      repeatEveryKm: 10000,
      isCompleted: false,
    });

    const { next, rescheduled } = computeCompletedReminderState(rem, 45800, now);
    expect(rescheduled).toBe(true);
    expect(next.isCompleted).toBe(false);
    expect(next.dueOdometerKm).toBe(55800);
    expect(next.completedAt).toBe(now.toISOString());
    expect(next.syncStatus).toBe('pending');
  });

  it('reschedules repeating km + months reminder advancing both targets', () => {
    const rem = makeReminder({
      id: 'rem_service',
      dueOdometerKm: 45000,
      dueDate: '2026-12-01',
      repeatEveryKm: 15000,
      repeatEveryMonths: 12,
      isCompleted: false,
    });

    const { next, rescheduled } = computeCompletedReminderState(rem, 46200, now);
    expect(rescheduled).toBe(true);
    expect(next.isCompleted).toBe(false);
    expect(next.dueOdometerKm).toBe(61200);
    expect(next.dueDate).toBe('2027-12-28');
    expect(next.syncStatus).toBe('pending');
  });

  it('clears passed non-repeating date target when rescheduling a km-only repeating reminder', () => {
    const rem = makeReminder({
      id: 'rem_km_only',
      dueOdometerKm: 45000,
      dueDate: '2026-12-01',
      repeatEveryKm: 10000,
      isCompleted: false,
    });

    const { next, rescheduled } = computeCompletedReminderState(rem, 46000, now);
    expect(rescheduled).toBe(true);
    expect(next.dueOdometerKm).toBe(56000);
    expect(next.dueDate).toBeUndefined();
  });
});
