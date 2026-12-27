import { getAllActiveSnapshot } from '../db/operations';
import type { CatalogItem, FuelLog, GenericEntry, Vehicle } from '../types/models';
import { ENTRY_VISUAL_META, isActiveEntryFormType } from './entryMeta';
import { csvEscape } from './format';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function exportBackupJson(): Promise<void> {
  const snapshot = await getAllActiveSnapshot();
  const payload = {
    app: 'my_driivo',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    ...snapshot,
  };
  triggerDownload(
    `my_driivo_backup_${dateStamp()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function exportFuelLogsCsv(
  logs: FuelLog[],
  vehicles: Vehicle[],
  catalogs: CatalogItem[]
): void {
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const catalogById = new Map(catalogs.map((c) => [c.id, c.name]));

  const headers = [
    'Ημερομηνία/Ώρα',
    'Όχημα',
    'Χιλιομετρητής (km)',
    'Καύσιμο',
    'Τιμή/L (€)',
    'Λίτρα (L)',
    'Συνολικό Κόστος (€)',
    'Γεμάτη Δεξαμενή',
    'Βενζινάδικο',
    'Οδηγός',
    'Μέθοδος Πληρωμής',
    'Σημειώσεις',
  ];

  const rows = [...logs]
    .filter((l) => !l.deletedAt)
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
    .map((l) => {
      const v = vehicleById.get(l.vehicleId);
      return [
        l.dateTime,
        v ? `${v.name} (${v.brand} ${v.model})` : l.vehicleId,
        l.odometerKm,
        catalogById.get(l.fuelTypeId) ?? l.fuelTypeId,
        l.pricePerLiter.toFixed(3),
        l.liters.toFixed(2),
        l.totalCost.toFixed(2),
        l.isFullTank ? 'Ναι' : 'Όχι',
        l.stationId ? catalogById.get(l.stationId) ?? l.stationId : '',
        l.driver ?? '',
        l.paymentMethodId ? catalogById.get(l.paymentMethodId) ?? l.paymentMethodId : '',
        l.notes ?? '',
      ]
        .map(csvEscape)
        .join(';');
    });

  // Add UTF-8 BOM so Excel opens Greek text correctly
  const csv = '\uFEFF' + [headers.map(csvEscape).join(';'), ...rows].join('\r\n');
  triggerDownload(`my_driivo_refuels_${dateStamp()}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportEntriesCsv(
  entries: GenericEntry[],
  vehicles: Vehicle[],
  catalogs: CatalogItem[]
): void {
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const catalogById = new Map(catalogs.map((c) => [c.id, c.name]));

  const headers = [
    'Ημερομηνία/Ώρα',
    'Τύπος Καταχώρησης',
    'Όχημα',
    'Κατηγορία',
    'Ποσό (€)',
    'Χιλιομετρητής (km)',
    'Τόπος / Συνεργείο',
    'Αφετηρία',
    'Προορισμός',
    'Απόσταση (km)',
    'Μέθοδος Πληρωμής',
    'Οδηγός',
    'Σημειώσεις',
  ];

  const rows = [...entries]
    .filter((e) => !e.deletedAt)
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
    .map((e) => {
      const v = vehicleById.get(e.vehicleId);
      const md = e.metadata ?? {};
      const typeLabel = isActiveEntryFormType(e.type) ? ENTRY_VISUAL_META[e.type].label : e.type;
      const place =
        (typeof md.workshopName === 'string' && md.workshopName) ||
        (typeof md.place === 'string' && md.place) ||
        (typeof md.source === 'string' && md.source) ||
        (e.vendorId ? catalogById.get(e.vendorId) ?? e.vendorId : '');

      return [
        e.dateTime,
        typeLabel,
        v ? `${v.name} (${v.brand} ${v.model})` : e.vehicleId,
        e.categoryId ? catalogById.get(e.categoryId) ?? e.categoryId : '',
        e.amount !== undefined ? e.amount.toFixed(2) : '',
        e.odometerKm ?? '',
        place,
        typeof md.origin === 'string' ? md.origin : '',
        typeof md.destination === 'string' ? md.destination : '',
        typeof md.distanceKm === 'number' ? md.distanceKm : '',
        e.paymentMethodId ? catalogById.get(e.paymentMethodId) ?? e.paymentMethodId : '',
        e.driver ?? '',
        e.notes ?? '',
      ]
        .map(csvEscape)
        .join(';');
    });

  const csv = '\uFEFF' + [headers.map(csvEscape).join(';'), ...rows].join('\r\n');
  triggerDownload(`my_driivo_entries_${dateStamp()}.csv`, csv, 'text/csv;charset=utf-8');
}
