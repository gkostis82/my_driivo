import { getAllActiveSnapshot } from '../db/operations';
import type { CatalogItem, FuelLog, Vehicle } from '../types/models';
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
    schemaVersion: 1,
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
