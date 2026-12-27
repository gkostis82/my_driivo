import {
  BellPlus,
  CheckSquare,
  Fuel,
  Gauge,
  Receipt,
  Route,
  TrendingUp,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { CatalogKind, EntryType } from '../types/models';

export type ActiveEntryFormType = 'expense' | 'service' | 'income' | 'trip' | 'odometer';

export type TimelineCategory = 'refuel' | ActiveEntryFormType;

export interface EntryVisualMeta {
  key: TimelineCategory | 'checklist' | 'reminder';
  label: string;
  pluralLabel: string;
  description: string;
  color: string;
  icon: LucideIcon;
  categoryKind?: CatalogKind;
  vendorKind?: CatalogKind;
  isCost?: boolean;
  isIncome?: boolean;
}

export const ENTRY_VISUAL_META: Record<TimelineCategory, EntryVisualMeta> = {
  refuel: {
    key: 'refuel',
    label: 'Ανεφοδιασμός',
    pluralLabel: 'Ανεφοδιασμοί',
    description: 'Καύσιμα, λίτρα & κατανάλωση',
    color: '#F57C00',
    icon: Fuel,
    categoryKind: 'fuel_type',
    vendorKind: 'station',
    isCost: true,
  },
  expense: {
    key: 'expense',
    label: 'Δαπάνη',
    pluralLabel: 'Δαπάνες',
    description: 'Διόδια, πάρκινγκ, ασφάλεια',
    color: '#E53935',
    icon: Receipt,
    categoryKind: 'expense_type',
    isCost: true,
  },
  service: {
    key: 'service',
    label: 'Επισκευή',
    pluralLabel: 'Επισκευές',
    description: 'Σέρβις, συνεργείο, ανταλλακτικά',
    color: '#6D4C41',
    icon: Wrench,
    categoryKind: 'service_type',
    vendorKind: 'workshop',
    isCost: true,
  },
  income: {
    key: 'income',
    label: 'Έσοδο',
    pluralLabel: 'Έσοδα',
    description: 'Επιστροφές, δρομολόγια, έσοδα',
    color: '#2E7D32',
    icon: TrendingUp,
    categoryKind: 'income_type',
    isIncome: true,
  },
  trip: {
    key: 'trip',
    label: 'Διαδρομή',
    pluralLabel: 'Διαδρομές',
    description: 'Αφετηρία, προορισμός, χλμ',
    color: '#1E88E5',
    icon: Route,
  },
  odometer: {
    key: 'odometer',
    label: 'Χιλιομετρητής',
    pluralLabel: 'Καταγραφές χλμ',
    description: 'Γρήγορη ενημέρωση χιλιομέτρων',
    color: '#546E7A',
    icon: Gauge,
  },
};

export const EXTRA_QUICK_META: Record<'checklist' | 'reminder', EntryVisualMeta> = {
  checklist: {
    key: 'checklist',
    label: 'Λίστα ελέγχου',
    pluralLabel: 'Λίστες ελέγχου',
    description: 'Έλεγχος ταξιδιού ή συντήρησης',
    color: '#00897B',
    icon: CheckSquare,
  },
  reminder: {
    key: 'reminder',
    label: 'Υπενθύμιση',
    pluralLabel: 'Υπενθυμίσεις',
    description: 'Ημερομηνία ή χιλιόμετρα',
    color: '#8E24AA',
    icon: BellPlus,
  },
};

export const TRIP_PURPOSES = [
  { value: 'personal', label: 'Προσωπική' },
  { value: 'business', label: 'Επαγγελματική' },
  { value: 'travel', label: 'Ταξίδι' },
] as const;

export function getTripPurposeLabel(value: unknown): string {
  const found = TRIP_PURPOSES.find((p) => p.value === value);
  return found ? found.label : typeof value === 'string' && value ? value : 'Διαδρομή';
}

export function isActiveEntryFormType(type: EntryType): type is ActiveEntryFormType {
  return (
    type === 'expense' ||
    type === 'service' ||
    type === 'income' ||
    type === 'trip' ||
    type === 'odometer'
  );
}
