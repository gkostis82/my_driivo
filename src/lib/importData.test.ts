import { describe, expect, it } from 'vitest';
import {
  analyzeImportFile,
  parseFlexibleDateTime,
  parseFlexibleNumber,
} from './importData';
import { INITIAL_CATALOGS } from '../db/seed';
import type { FuelLog, Vehicle } from '../types/models';

const existingVehicle: Vehicle = {
  id: 'veh_1',
  name: 'Corolla',
  brand: 'Toyota',
  model: 'Corolla',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 10000,
  currentOdometerKm: 12000,
  isDefault: true,
  isArchived: false,
  updatedAt: '2026-10-01T00:00:00.000Z',
  syncStatus: 'synced',
};

const existingFuel: FuelLog = {
  id: 'fuel_existing',
  vehicleId: 'veh_1',
  dateTime: '2026-10-10T10:00:00.000Z',
  odometerKm: 12000,
  fuelTypeId: 'fuel_unleaded_95',
  pricePerLiter: 1.8,
  liters: 30,
  totalCost: 54,
  isFullTank: true,
  stationId: 'st_shell',
  updatedAt: '2026-10-10T10:00:00.000Z',
  syncStatus: 'synced',
};

describe('parseFlexibleNumber & parseFlexibleDateTime', () => {
  it('parses Greek & US decimals and odometer thousands', () => {
    expect(parseFlexibleNumber('1,789')).toBe(1.789);
    expect(parseFlexibleNumber('1.234,56 €')).toBe(1234.56);
    expect(parseFlexibleNumber('45.120 km', true)).toBe(45120);
    expect(parseFlexibleNumber('34.5 L')).toBe(34.5);
  });

  it('parses DD/MM/YYYY and ISO date formats', () => {
    const d1 = parseFlexibleDateTime('15/11/2026 14:30');
    expect(d1).not.toBeNull();
    expect(d1?.startsWith('2026-11-15')).toBe(true);

    const d2 = parseFlexibleDateTime('2026-12-01T09:15:00.000Z');
    expect(d2).toBe('2026-12-01T09:15:00.000Z');
  });
});

describe('analyzeImportFile', () => {
  it('parses Drivvo multi-section CSV and deduplicates against existing records', () => {
    const drivvoCsv = [
      '##Refuelling',
      'Date,Odometer,Fuel,Price,Liters,Total,Full tank,Station,Payment,Notes',
      '10/10/2026 10:00,12000,Gasoline,1.800,30.00,54.00,Yes,Shell,Card,Duplicate refuel',
      '20/10/2026 18:15,12550,Gasoline,1.790,32.00,57.28,Yes,BP,Card,New refuel',
      '##Expense',
      'Date,Odometer,Type,Total,Place,Payment,Notes',
      '22/10/2026,12600,Tolls,12.50,Attiki Odos,Card,Airport',
      '##Service',
      'Date,Odometer,Type,Total,Place,Notes',
      '25/10/2026,12700,Oil change,95.00,Toyota Service,5W-30',
      '##Income',
      'Date,Odometer,Type,Total,Notes',
      '28/10/2026,12800,Reimbursement,60.00,Work trip',
      '##Route',
      'Date,Start odometer,End odometer,Distance,Origin,Destination,Notes',
      '29/10/2026,12800,12950,150,Athens,Corinth,Client visit',
    ].join('\n');

    const res = analyzeImportFile('drivvo_export.csv', drivvoCsv, 'veh_1', {
      vehicles: [existingVehicle],
      catalogs: INITIAL_CATALOGS,
      fuelLogs: [existingFuel],
      entries: [],
      reminders: [],
    });

    expect(res.ok).toBe(true);
    expect(res.formatLabel).toContain('Drivvo');
    expect(res.counts.fuel).toBe(1); // 1 new, 1 duplicate
    expect(res.counts.duplicates).toBe(1);
    expect(res.counts.expense).toBe(1);
    expect(res.counts.service).toBe(1);
    expect(res.counts.income).toBe(1);
    expect(res.counts.trip).toBe(1);
    expect(res.newFuelLogs[0].odometerKm).toBe(12550);
    expect(res.newFuelLogs[0].stationId).toBe('st_bp');
  });

  it('parses my_driivo JSON backup and skips duplicate IDs & fingerprints', () => {
    const json = JSON.stringify({
      app: 'my_driivo',
      schemaVersion: 2,
      vehicles: [existingVehicle],
      fuelLogs: [
        existingFuel,
        {
          ...existingFuel,
          id: 'fuel_new_json',
          dateTime: '2026-11-01T12:00:00.000Z',
          odometerKm: 12600,
          totalCost: 60,
          liters: 33,
        },
      ],
      entries: [
        {
          id: 'ent_json_1',
          type: 'odometer',
          vehicleId: 'veh_1',
          dateTime: '2026-11-05T12:00:00.000Z',
          odometerKm: 12900,
        },
      ],
    });

    const res = analyzeImportFile('backup.json', json, 'veh_1', {
      vehicles: [existingVehicle],
      catalogs: INITIAL_CATALOGS,
      fuelLogs: [existingFuel],
      entries: [],
      reminders: [],
    });

    expect(res.ok).toBe(true);
    expect(res.counts.vehicles).toBe(0);
    expect(res.counts.fuel).toBe(1);
    expect(res.counts.odometer).toBe(1);
    expect(res.counts.duplicates).toBe(2); // existing vehicle + existing fuel log
  });

  it('parses flat Greek my_driivo CSV with semicolon delimiter', () => {
    const csv = [
      '\uFEFFΗμερομηνία/Ώρα;Όχημα;Χιλιομετρητής (km);Καύσιμο;Τιμή/L (€);Λίτρα (L);Συνολικό Κόστος (€);Γεμάτη Δεξαμενή;Βενζινάδικο;Οδηγός;Μέθοδος Πληρωμής;Σημειώσεις',
      '2026-11-12T18:00:00.000Z;Corolla;13100;Αμόλυβδη 95;1,779;30,00;53,37;Ναι;ΕΚΟ;Κώστας;Κάρτα;Τεστ',
    ].join('\r\n');

    const res = analyzeImportFile('my_driivo_refuels.csv', csv, 'veh_1', {
      vehicles: [existingVehicle],
      catalogs: INITIAL_CATALOGS,
      fuelLogs: [existingFuel],
      entries: [],
      reminders: [],
    });

    expect(res.ok).toBe(true);
    expect(res.counts.fuel).toBe(1);
    expect(res.newFuelLogs[0].stationId).toBe('st_eko');
    expect(res.newFuelLogs[0].totalCost).toBe(53.37);
  });
});
