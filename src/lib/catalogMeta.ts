import {
  Building2,
  CreditCard,
  Fuel,
  MapPin,
  Receipt,
  TrendingUp,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { CatalogItem, CatalogKind, FuelLog, GenericEntry, Vehicle } from '../types/models';

export interface CatalogKindMeta {
  kind: CatalogKind;
  label: string;
  singularLabel: string;
  placeholder: string;
  accent: string;
  icon: LucideIcon;
}

export const CATALOG_KINDS: CatalogKindMeta[] = [
  {
    kind: 'fuel_type',
    label: 'Τύποι καυσίμου',
    singularLabel: 'Τύπος καυσίμου',
    placeholder: 'π.χ. Αμόλυβδη 98, Ηλεκτρικό',
    accent: '#F57C00',
    icon: Fuel,
  },
  {
    kind: 'station',
    label: 'Βενζινάδικα',
    singularLabel: 'Βενζινάδικο',
    placeholder: 'π.χ. Revoil, Coral, ΕΤΕΚΑ',
    accent: '#FFB300',
    icon: MapPin,
  },
  {
    kind: 'workshop',
    label: 'Συνεργεία',
    singularLabel: 'Συνεργείο',
    placeholder: 'π.χ. Honda Moto Center',
    accent: '#6D4C41',
    icon: Building2,
  },
  {
    kind: 'service_type',
    label: 'Τύποι επισκευών',
    singularLabel: 'Τύπος επισκευής',
    placeholder: 'π.χ. Ιμάντας, Μπουζί, Ανάρτηση',
    accent: '#5D4037',
    icon: Wrench,
  },
  {
    kind: 'expense_type',
    label: 'Κατηγορίες δαπανών',
    singularLabel: 'Κατηγορία δαπάνης',
    placeholder: 'π.χ. Εξοπλισμός, Γκαράζ, ΦΠΑ',
    accent: '#E53935',
    icon: Receipt,
  },
  {
    kind: 'income_type',
    label: 'Κατηγορίες εσόδων',
    singularLabel: 'Κατηγορία εσόδου',
    placeholder: 'π.χ. Delivery, Επιστροφή φόρου',
    accent: '#2E7D32',
    icon: TrendingUp,
  },
  {
    kind: 'payment_method',
    label: 'Μέθοδοι πληρωμής',
    singularLabel: 'Μέθοδος πληρωμής',
    placeholder: 'π.χ. Revolut, IRIS, Εταιρική κάρτα',
    accent: '#1E88E5',
    icon: CreditCard,
  },
];

export const CATALOG_COLOR_PALETTE = [
  '#006978',
  '#00897B',
  '#F57C00',
  '#FFB300',
  '#E53935',
  '#D81B60',
  '#8E24AA',
  '#5E35B1',
  '#1E88E5',
  '#0288D1',
  '#2E7D32',
  '#43A047',
  '#6D4C41',
  '#455A64',
  '#546E7A',
  '#757575',
];

export function countCatalogUsage(
  item: CatalogItem,
  fuelLogs: FuelLog[],
  entries: GenericEntry[],
  vehicles: Vehicle[]
): number {
  const activeLogs = fuelLogs.filter((l) => !l.deletedAt);
  const activeEntries = entries.filter((e) => !e.deletedAt);
  const activeVehicles = vehicles.filter((v) => !v.deletedAt);

  switch (item.kind) {
    case 'fuel_type':
      return (
        activeLogs.filter((l) => l.fuelTypeId === item.id).length +
        activeVehicles.filter((v) => v.fuelTypeIds.includes(item.id)).length
      );
    case 'station':
      return activeLogs.filter((l) => l.stationId === item.id).length;
    case 'workshop':
      return activeEntries.filter((e) => e.vendorId === item.id).length;
    case 'service_type':
    case 'expense_type':
    case 'income_type':
      return activeEntries.filter((e) => e.categoryId === item.id).length;
    case 'payment_method':
      return (
        activeLogs.filter((l) => l.paymentMethodId === item.id).length +
        activeEntries.filter((e) => e.paymentMethodId === item.id).length
      );
    default:
      return 0;
  }
}
