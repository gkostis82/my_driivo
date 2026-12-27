import type {
  CatalogItem,
  CatalogKind,
  EntryType,
  FuelLog,
  GenericEntry,
  Reminder,
  Vehicle,
} from '../types/models';
import { createId } from '../db/operations';
import { ENTRY_VISUAL_META } from './entryMeta';
import { formatCurrency, formatKm } from './format';

export interface ImportExistingState {
  vehicles: Vehicle[];
  catalogs: CatalogItem[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
}

export interface ImportPreviewRow {
  id: string;
  dateTime: string;
  kindLabel: string;
  color: string;
  summary: string;
  valueLabel: string;
  status: 'new' | 'duplicate';
}

export interface ImportAnalysisResult {
  ok: boolean;
  error?: string;
  formatLabel: string;
  newVehicles: Vehicle[];
  newCatalogs: CatalogItem[];
  newFuelLogs: FuelLog[];
  newEntries: GenericEntry[];
  newReminders: Reminder[];
  duplicateFuelLogs: FuelLog[];
  duplicateEntries: GenericEntry[];
  duplicateCount: number;
  warnings: string[];
  previewRows: ImportPreviewRow[];
  counts: {
    fuel: number;
    expense: number;
    service: number;
    income: number;
    trip: number;
    odometer: number;
    vehicles: number;
    reminders: number;
    catalogs: number;
    duplicates: number;
    totalNewRecords: number;
  };
}

function normalizeKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()€$%:/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseFlexibleNumber(raw: string | number | undefined | null, isIntegerOdometer = false): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s) return null;

  // Strip currency symbols, units and spaces
  s = s.replace(/[€$£\s]/g, '').replace(/(km|χλμ|l|lt|liters|λίτρα)$/i, '');
  if (!s) return null;

  if (isIntegerOdometer) {
    // Handle Greek/European thousands separator e.g. "45.120" or "45,120"
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
      const stripped = s.replace(/[.,]/g, '');
      const n = Number(stripped);
      return Number.isFinite(n) ? n : null;
    }
  }

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // European: 1.234,56
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // US: 1,234.56
      s = s.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function parseFlexibleDateTime(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // ISO-like YYYY-MM-DD or full ISO
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
    const normalized = s.includes('T') ? s : s.replace(' ', 'T');
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  // DD/MM/YYYY [HH:mm[:ss]] or DD-MM-YYYY or DD.MM.YYYY
  const dmy = s.match(
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (dmy) {
    let part1 = Number(dmy[1]);
    let part2 = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const hour = dmy[4] ? Number(dmy[4]) : 12;
    const minute = dmy[5] ? Number(dmy[5]) : 0;
    const second = dmy[6] ? Number(dmy[6]) : 0;

    // Default to DD/MM/YYYY unless second number > 12 (US MM/DD/YYYY)
    let day = part1;
    let month = part2;
    if (part2 > 12 && part1 <= 12) {
      month = part1;
      day = part2;
    }

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(year, month - 1, day, hour, minute, second);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) return fallback.toISOString();
  return null;
}

function parseBool(raw: string | boolean | number | undefined | null, fallback = true): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (!raw) return fallback;
  const v = normalizeKey(String(raw));
  if (['1', 'true', 'yes', 'y', 'ναι', 'sim', 'full', 'γεματο', 'γεματη'].includes(v)) return true;
  if (['0', 'false', 'no', 'n', 'οχι', 'nao', 'partial', 'μερικο'].includes(v)) return false;
  return fallback;
}

export function fuelLogFingerprint(log: Pick<FuelLog, 'vehicleId' | 'dateTime' | 'odometerKm' | 'totalCost' | 'liters'>): string {
  const day = log.dateTime.slice(0, 10);
  return [
    log.vehicleId,
    day,
    Math.round(log.odometerKm),
    (Math.round(log.totalCost * 100) / 100).toFixed(2),
    (Math.round(log.liters * 100) / 100).toFixed(2),
  ].join('|');
}

export function genericEntryFingerprint(
  entry: Pick<GenericEntry, 'vehicleId' | 'type' | 'dateTime' | 'odometerKm' | 'amount' | 'categoryId' | 'notes'>
): string {
  const day = entry.dateTime.slice(0, 10);
  return [
    entry.vehicleId,
    entry.type,
    day,
    entry.odometerKm !== undefined ? Math.round(entry.odometerKm) : '',
    entry.amount !== undefined ? (Math.round(entry.amount * 100) / 100).toFixed(2) : '',
    (entry.categoryId ?? '').toLowerCase(),
    (entry.notes ?? '').trim().toLowerCase().slice(0, 40),
  ].join('|');
}

function detectDelimiter(lines: string[]): string {
  const candidates = [';', ',', '\t'];
  const sample = lines.filter((l) => l.trim() && !l.trim().startsWith('##')).slice(0, 8);
  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let counts: number[] = [];
    for (const line of sample) {
      counts.push(parseCsvLine(line, delim).length);
    }
    const maxCols = Math.max(0, ...counts);
    const minCols = Math.min(...counts);
    const score = maxCols > 1 ? maxCols * 10 - (maxCols - minCols) : 0;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function splitCsvLines(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, '');
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      lines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const CATALOG_ALIASES: Record<string, string> = {
  // Fuel types
  'gasoline': 'fuel_unleaded_95',
  'petrol': 'fuel_unleaded_95',
  'unleaded': 'fuel_unleaded_95',
  'unleaded 95': 'fuel_unleaded_95',
  'βενζινη': 'fuel_unleaded_95',
  'αμολυβδη': 'fuel_unleaded_95',
  'αμολυβδη 95': 'fuel_unleaded_95',
  'unleaded 100': 'fuel_unleaded_100',
  'premium': 'fuel_unleaded_100',
  'αμολυβδη 100': 'fuel_unleaded_100',
  'diesel': 'fuel_diesel',
  'πετρελαιο': 'fuel_diesel',
  'lpg': 'fuel_lpg',
  'υγραεριο': 'fuel_lpg',

  // Payment methods
  'cash': 'pm_cash',
  'μετρητα': 'pm_cash',
  'dinheiro': 'pm_cash',
  'card': 'pm_card',
  'credit card': 'pm_card',
  'debit card': 'pm_card',
  'καρτα': 'pm_card',
  'google pay': 'pm_apple_google_pay',
  'apple pay': 'pm_apple_google_pay',

  // Expenses
  'tolls': 'exp_tolls',
  'toll': 'exp_tolls',
  'διοδια': 'exp_tolls',
  'parking': 'exp_parking',
  'παρκινγκ': 'exp_parking',
  'insurance': 'exp_insurance',
  'ασφαλεια': 'exp_insurance',
  'tax': 'exp_road_tax',
  'road tax': 'exp_road_tax',
  'τελη': 'exp_road_tax',
  'τελη κυκλοφοριας': 'exp_road_tax',
  'car wash': 'exp_wash',
  'wash': 'exp_wash',
  'πλυσιμο': 'exp_wash',
  'fine': 'exp_fine',
  'προστιμο': 'exp_fine',

  // Services
  'oil change': 'srv_oil',
  'αλλαγη λαδιων': 'srv_oil',
  'service': 'srv_regular',
  'maintenance': 'srv_regular',
  'σερβις': 'srv_regular',
  'τακτικο σερβις': 'srv_regular',
  'tires': 'srv_tires',
  'tyres': 'srv_tires',
  'ελαστικα': 'srv_tires',
  'brakes': 'srv_brakes',
  'φρενα': 'srv_brakes',
  'battery': 'srv_battery',
  'μπαταρια': 'srv_battery',
  'inspection': 'srv_kteo',
  'kteo': 'srv_kteo',
  'κτεο': 'srv_kteo',
};

class CatalogResolver {
  private byKindAndName = new Map<string, CatalogItem>();
  private byId = new Map<string, CatalogItem>();
  public created: CatalogItem[] = [];

  constructor(existing: CatalogItem[]) {
    for (const c of existing) {
      this.byId.set(c.id, c);
      this.byKindAndName.set(`${c.kind}|${normalizeKey(c.name)}`, c);
    }
  }

  resolve(kind: CatalogKind, rawName: string | undefined | null, fallbackId?: string): string | undefined {
    const clean = (rawName ?? '').trim();
    if (!clean) return fallbackId;

    // Direct ID match
    if (this.byId.has(clean)) return clean;

    const norm = normalizeKey(clean);
    const exact = this.byKindAndName.get(`${kind}|${norm}`);
    if (exact) return exact.id;

    // Known alias match
    const aliasId = CATALOG_ALIASES[norm];
    if (aliasId && this.byId.has(aliasId)) {
      const target = this.byId.get(aliasId);
      if (target && target.kind === kind) return target.id;
    }

    // Create new catalog item
    const item: CatalogItem = {
      id: createId('cat'),
      kind,
      name: clean,
      isActive: true,
      sortOrder: 90 + this.created.length,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };
    this.byId.set(item.id, item);
    this.byKindAndName.set(`${kind}|${norm}`, item);
    this.created.push(item);
    return item.id;
  }
}

function findColumn(headers: string[], candidates: string[]): number {
  const normHeaders = headers.map(normalizeKey);
  for (const cand of candidates) {
    const nc = normalizeKey(cand);
    const exactIdx = normHeaders.indexOf(nc);
    if (exactIdx !== -1) return exactIdx;
  }
  for (const cand of candidates) {
    const nc = normalizeKey(cand);
    const partialIdx = normHeaders.findIndex((h) => h.includes(nc) || (nc.length > 3 && nc.includes(h) && h.length > 2));
    if (partialIdx !== -1) return partialIdx;
  }
  return -1;
}

type SectionKind = 'refuel' | 'expense' | 'service' | 'income' | 'trip' | 'odometer' | 'ignore';

function detectSectionKind(sectionLine: string): SectionKind {
  const s = normalizeKey(sectionLine.replace(/^#+/, ''));
  if (/(refuel|abastecimento|fuel|ανεφοδιασμ|καυσιμ)/.test(s)) return 'refuel';
  if (/(expense|despesa|δαπαν|εξοδ)/.test(s)) return 'expense';
  if (/(service|servico|maintenance|επισκευ|σερβις|συντηρησ)/.test(s)) return 'service';
  if (/(income|receita|εσοδ)/.test(s)) return 'income';
  if (/(route|trip|percurso|διαδρομ)/.test(s)) return 'trip';
  if (/(odometer|χιλιομετρ)/.test(s)) return 'odometer';
  return 'ignore';
}

function detectFlatEntryType(rawType: string): 'refuel' | EntryType | null {
  const s = normalizeKey(rawType);
  if (!s) return null;
  if (/(refuel|fuel|ανεφοδιασμ|καυσιμ)/.test(s)) return 'refuel';
  if (/(expense|δαπαν|εξοδ)/.test(s)) return 'expense';
  if (/(service|επισκευ|σερβις)/.test(s)) return 'service';
  if (/(income|εσοδ)/.test(s)) return 'income';
  if (/(trip|route|διαδρομ)/.test(s)) return 'trip';
  if (/(odometer|χιλιομετρ)/.test(s)) return 'odometer';
  return null;
}

function buildAnalysisOutput(params: {
  formatLabel: string;
  newVehicles: Vehicle[];
  newCatalogs: CatalogItem[];
  newFuelLogs: FuelLog[];
  newEntries: GenericEntry[];
  newReminders: Reminder[];
  duplicateFuelLogs: FuelLog[];
  duplicateEntries: GenericEntry[];
  duplicateVehiclesCount: number;
  duplicateRemindersCount: number;
  warnings: string[];
  previewRows: ImportPreviewRow[];
}): ImportAnalysisResult {
  const {
    formatLabel,
    newVehicles,
    newCatalogs,
    newFuelLogs,
    newEntries,
    newReminders,
    duplicateFuelLogs,
    duplicateEntries,
    duplicateVehiclesCount,
    duplicateRemindersCount,
    warnings,
    previewRows,
  } = params;

  const expense = newEntries.filter((e) => e.type === 'expense').length;
  const service = newEntries.filter((e) => e.type === 'service').length;
  const income = newEntries.filter((e) => e.type === 'income').length;
  const trip = newEntries.filter((e) => e.type === 'trip').length;
  const odometer = newEntries.filter((e) => e.type === 'odometer').length;
  const duplicates =
    duplicateFuelLogs.length +
    duplicateEntries.length +
    duplicateVehiclesCount +
    duplicateRemindersCount;

  const totalNewRecords =
    newFuelLogs.length + newEntries.length + newVehicles.length + newReminders.length;

  return {
    ok: true,
    formatLabel,
    newVehicles,
    newCatalogs,
    newFuelLogs,
    newEntries,
    newReminders,
    duplicateFuelLogs,
    duplicateEntries,
    duplicateCount: duplicates,
    warnings,
    previewRows: previewRows.slice(0, 30),
    counts: {
      fuel: newFuelLogs.length,
      expense,
      service,
      income,
      trip,
      odometer,
      vehicles: newVehicles.length,
      reminders: newReminders.length,
      catalogs: newCatalogs.length,
      duplicates,
      totalNewRecords,
    },
  };
}

/**
 * Parses and validates an imported JSON backup or CSV (Drivvo multi-section or flat / my_driivo)
 * against existing IndexedDB records, producing a deduplicated preview before saving.
 */
export function analyzeImportFile(
  fileName: string,
  content: string,
  targetVehicleId: string,
  existing: ImportExistingState
): ImportAnalysisResult {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return emptyError('Το αρχείο είναι κενό.');
  }

  const isJson = fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (isJson) {
    return analyzeJsonImport(trimmed, targetVehicleId, existing);
  }
  return analyzeCsvImport(trimmed, targetVehicleId, existing);
}

function emptyError(error: string): ImportAnalysisResult {
  return {
    ok: false,
    error,
    formatLabel: 'Άγνωστη μορφή',
    newVehicles: [],
    newCatalogs: [],
    newFuelLogs: [],
    newEntries: [],
    newReminders: [],
    duplicateFuelLogs: [],
    duplicateEntries: [],
    duplicateCount: 0,
    warnings: [],
    previewRows: [],
    counts: {
      fuel: 0,
      expense: 0,
      service: 0,
      income: 0,
      trip: 0,
      odometer: 0,
      vehicles: 0,
      reminders: 0,
      catalogs: 0,
      duplicates: 0,
      totalNewRecords: 0,
    },
  };
}

function analyzeJsonImport(
  text: string,
  targetVehicleId: string,
  existing: ImportExistingState
): ImportAnalysisResult {
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return emptyError('Το JSON αρχείο δεν έχει έγκυρη δομή backup του my_driivo.');
    }
    parsed = raw as Record<string, unknown>;
  } catch {
    return emptyError('Αδυναμία ανάγνωσης JSON — ελέγξτε ότι το αρχείο δεν είναι κατεστραμμένο.');
  }

  const existingVehicleIds = new Set(existing.vehicles.map((v) => v.id));
  const existingCatalogIds = new Set(existing.catalogs.map((c) => c.id));
  const existingFuelIds = new Set(existing.fuelLogs.map((f) => f.id));
  const existingFuelFps = new Set(existing.fuelLogs.map(fuelLogFingerprint));
  const existingEntryIds = new Set(existing.entries.map((e) => e.id));
  const existingEntryFps = new Set(existing.entries.map(genericEntryFingerprint));
  const existingReminderIds = new Set(existing.reminders.map((r) => r.id));

  const newVehicles: Vehicle[] = [];
  const newCatalogs: CatalogItem[] = [];
  const newFuelLogs: FuelLog[] = [];
  const newEntries: GenericEntry[] = [];
  const newReminders: Reminder[] = [];
  const duplicateFuelLogs: FuelLog[] = [];
  const duplicateEntries: GenericEntry[] = [];
  let duplicateVehiclesCount = 0;
  let duplicateRemindersCount = 0;
  const warnings: string[] = [];
  const previewRows: ImportPreviewRow[] = [];

  const now = new Date().toISOString();

  // Vehicles
  if (Array.isArray(parsed.vehicles)) {
    for (const raw of parsed.vehicles) {
      if (!raw || typeof raw !== 'object') continue;
      const v = raw as Partial<Vehicle>;
      if (!v.id || !v.name) continue;
      if (existingVehicleIds.has(v.id)) {
        duplicateVehiclesCount++;
      } else {
        existingVehicleIds.add(v.id);
        newVehicles.push({
          id: v.id,
          name: String(v.name),
          brand: String(v.brand ?? ''),
          model: String(v.model ?? ''),
          year: v.year,
          plate: v.plate,
          fuelTypeIds: Array.isArray(v.fuelTypeIds) ? v.fuelTypeIds : ['fuel_unleaded_95'],
          tankCapacityL: v.tankCapacityL,
          initialOdometerKm: Number(v.initialOdometerKm ?? 0),
          currentOdometerKm: Number(v.currentOdometerKm ?? 0),
          isDefault: Boolean(v.isDefault),
          isArchived: Boolean(v.isArchived),
          notes: v.notes,
          updatedAt: v.updatedAt || now,
          syncStatus: 'pending',
          isDemo: false,
        });
      }
    }
  }

  // Catalogs
  if (Array.isArray(parsed.catalogs)) {
    for (const raw of parsed.catalogs) {
      if (!raw || typeof raw !== 'object') continue;
      const c = raw as Partial<CatalogItem>;
      if (!c.id || !c.kind || !c.name) continue;
      if (!existingCatalogIds.has(c.id)) {
        existingCatalogIds.add(c.id);
        newCatalogs.push({
          id: c.id,
          kind: c.kind,
          name: String(c.name),
          color: c.color,
          icon: c.icon,
          isActive: c.isActive !== false,
          sortOrder: Number(c.sortOrder ?? 50),
          updatedAt: c.updatedAt || now,
          syncStatus: 'pending',
        });
      }
    }
  }

  const fallbackVehicleId = targetVehicleId || newVehicles[0]?.id || existing.vehicles[0]?.id || '';

  // Fuel Logs
  if (Array.isArray(parsed.fuelLogs)) {
    for (const raw of parsed.fuelLogs) {
      if (!raw || typeof raw !== 'object') continue;
      const f = raw as Partial<FuelLog>;
      const dt = parseFlexibleDateTime(f.dateTime);
      const odo = parseFlexibleNumber(f.odometerKm, true);
      const cost = parseFlexibleNumber(f.totalCost);
      const liters = parseFlexibleNumber(f.liters);
      const ppl = parseFlexibleNumber(f.pricePerLiter) ?? (cost && liters && liters > 0 ? Math.round((cost / liters) * 1000) / 1000 : 0);

      if (!dt || odo === null || cost === null || liters === null) {
        warnings.push('Παραλείφθηκε ελλιπής εγγραφή ανεφοδιασμού στο JSON.');
        continue;
      }

      const vid = f.vehicleId && existingVehicleIds.has(f.vehicleId) ? f.vehicleId : fallbackVehicleId;
      const candidate: FuelLog = {
        id: f.id || createId('fuel'),
        vehicleId: vid,
        dateTime: dt,
        odometerKm: Math.round(odo),
        fuelTypeId: f.fuelTypeId || 'fuel_unleaded_95',
        pricePerLiter: ppl,
        totalCost: cost,
        liters,
        isFullTank: f.isFullTank !== false,
        stationId: f.stationId,
        driver: f.driver,
        paymentMethodId: f.paymentMethodId,
        notes: f.notes,
        updatedAt: f.updatedAt || now,
        syncStatus: 'pending',
        isDemo: false,
      };

      const fp = fuelLogFingerprint(candidate);
      const isDup = existingFuelIds.has(candidate.id) || existingFuelFps.has(fp);
      if (isDup) {
        duplicateFuelLogs.push(candidate);
      } else {
        existingFuelIds.add(candidate.id);
        existingFuelFps.add(fp);
        newFuelLogs.push(candidate);
      }

      previewRows.push({
        id: candidate.id,
        dateTime: candidate.dateTime,
        kindLabel: ENTRY_VISUAL_META.refuel.label,
        color: ENTRY_VISUAL_META.refuel.color,
        summary: `${formatKm(candidate.odometerKm)} • ${candidate.liters.toFixed(1)} L`,
        valueLabel: formatCurrency(candidate.totalCost),
        status: isDup ? 'duplicate' : 'new',
      });
    }
  }

  // Generic Entries
  if (Array.isArray(parsed.entries)) {
    for (const raw of parsed.entries) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as Partial<GenericEntry>;
      const dt = parseFlexibleDateTime(e.dateTime);
      if (!dt || !e.type) {
        warnings.push('Παραλείφθηκε ελλιπής καταχώρηση στο JSON.');
        continue;
      }
      const vid = e.vehicleId && existingVehicleIds.has(e.vehicleId) ? e.vehicleId : fallbackVehicleId;
      const candidate: GenericEntry = {
        id: e.id || createId(e.type.slice(0, 3)),
        type: e.type,
        vehicleId: vid,
        dateTime: dt,
        odometerKm: e.odometerKm !== undefined ? Math.round(Number(e.odometerKm)) : undefined,
        amount: e.amount !== undefined ? Number(e.amount) : undefined,
        categoryId: e.categoryId,
        vendorId: e.vendorId,
        paymentMethodId: e.paymentMethodId,
        driver: e.driver,
        notes: e.notes,
        metadata: e.metadata,
        updatedAt: e.updatedAt || now,
        syncStatus: 'pending',
        isDemo: false,
      };

      const fp = genericEntryFingerprint(candidate);
      const isDup = existingEntryIds.has(candidate.id) || existingEntryFps.has(fp);
      if (isDup) {
        duplicateEntries.push(candidate);
      } else {
        existingEntryIds.add(candidate.id);
        existingEntryFps.add(fp);
        newEntries.push(candidate);
      }

      const meta =
        candidate.type === 'expense' ||
        candidate.type === 'service' ||
        candidate.type === 'income' ||
        candidate.type === 'trip' ||
        candidate.type === 'odometer'
          ? ENTRY_VISUAL_META[candidate.type]
          : null;

      previewRows.push({
        id: candidate.id,
        dateTime: candidate.dateTime,
        kindLabel: meta?.label ?? candidate.type,
        color: meta?.color ?? '#006978',
        summary: candidate.notes || (candidate.odometerKm ? formatKm(candidate.odometerKm) : '—'),
        valueLabel:
          candidate.amount !== undefined
            ? formatCurrency(candidate.amount)
            : candidate.odometerKm !== undefined
              ? formatKm(candidate.odometerKm)
              : '—',
        status: isDup ? 'duplicate' : 'new',
      });
    }
  }

  // Reminders
  if (Array.isArray(parsed.reminders)) {
    for (const raw of parsed.reminders) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Partial<Reminder>;
      if (!r.id || !r.title) continue;
      if (existingReminderIds.has(r.id)) {
        duplicateRemindersCount++;
      } else {
        existingReminderIds.add(r.id);
        const vid = r.vehicleId && existingVehicleIds.has(r.vehicleId) ? r.vehicleId : fallbackVehicleId;
        newReminders.push({
          id: r.id,
          vehicleId: vid,
          title: String(r.title),
          templateKey: r.templateKey,
          dueOdometerKm: r.dueOdometerKm,
          dueDate: r.dueDate,
          repeatEveryKm: r.repeatEveryKm,
          repeatEveryMonths: r.repeatEveryMonths,
          isCompleted: Boolean(r.isCompleted),
          completedAt: r.completedAt,
          notes: r.notes,
          updatedAt: r.updatedAt || now,
          syncStatus: 'pending',
          isDemo: false,
        });
      }
    }
  }

  return buildAnalysisOutput({
    formatLabel: 'my_driivo JSON Backup',
    newVehicles,
    newCatalogs,
    newFuelLogs,
    newEntries,
    newReminders,
    duplicateFuelLogs,
    duplicateEntries,
    duplicateVehiclesCount,
    duplicateRemindersCount,
    warnings,
    previewRows,
  });
}

function analyzeCsvImport(
  text: string,
  targetVehicleId: string,
  existing: ImportExistingState
): ImportAnalysisResult {
  const lines = splitCsvLines(text);
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length < 2) {
    return emptyError('Το CSV δεν περιέχει αρκετές γραμμές (χρειάζεται κεφαλίδα + δεδομένα).');
  }

  const delimiter = detectDelimiter(nonEmpty);
  const hasDrivvoSections = nonEmpty.some((l) => l.trim().startsWith('##'));

  const resolver = new CatalogResolver(existing.catalogs);
  const existingFuelFps = new Set(existing.fuelLogs.map(fuelLogFingerprint));
  const existingEntryFps = new Set(existing.entries.map(genericEntryFingerprint));

  const newFuelLogs: FuelLog[] = [];
  const newEntries: GenericEntry[] = [];
  const duplicateFuelLogs: FuelLog[] = [];
  const duplicateEntries: GenericEntry[] = [];
  const warnings: string[] = [];
  const previewRows: ImportPreviewRow[] = [];

  const now = new Date().toISOString();

  const processTableRows = (
    sectionKind: SectionKind,
    headers: string[],
    rows: Array<{ lineNum: number; cols: string[] }>
  ) => {
    if (sectionKind === 'ignore') return;

    const colDate = findColumn(headers, ['date', 'datetime', 'ημερομηνια', 'ημερομηνια ωρα', 'data', 'fecha']);
    const colTime = findColumn(headers, ['time', 'ωρα', 'hora']);
    const colOdo = findColumn(headers, ['odometer', 'χιλιομετρητης', 'km', 'odometro', 'end odometer', 'τελικος χιλιομετρητης']);
    const colStartOdo = findColumn(headers, ['start odometer', 'initial odometer', 'αρχικος χιλιομετρητης', 'αρχικα χλμ']);
    const colDist = findColumn(headers, ['distance', 'αποσταση', 'distancia']);
    const colFuelType = findColumn(headers, ['fuel', 'fuel type', 'καυσιμο', 'combustivel']);
    const colPrice = findColumn(headers, ['price', 'price per liter', 'τιμη l', 'τιμη', 'preco']);
    const colLiters = findColumn(headers, ['liters', 'volume', 'quantity', 'λιτρα', 'litros', 'fuel amount']);
    const colTotal = findColumn(headers, ['total', 'total cost', 'cost', 'value', 'amount', 'συνολικο κοστος', 'κοστος', 'ποσο', 'valor']);
    const colFull = findColumn(headers, ['full tank', 'tank full', 'filled', 'γεματη δεξαμενη', 'tanque cheio']);
    const colStation = findColumn(headers, ['station', 'gas station', 'place', 'βενζιναδικο', 'τοπος', 'posto', 'local']);
    const colCategory = findColumn(headers, ['type', 'category', 'expense type', 'service type', 'income type', 'κατηγορια', 'τυπος', 'tipo']);
    const colRecordType = findColumn(headers, ['record type', 'entry type', 'ειδος καταχωρησης', 'τυπος καταχωρησης']);
    const colPayment = findColumn(headers, ['payment', 'payment method', 'μεθοδος πληρωμης', 'πληρωμη', 'pagamento']);
    const colDriver = findColumn(headers, ['driver', 'οδηγος', 'motorista']);
    const colNotes = findColumn(headers, ['notes', 'description', 'σημειωσεις', 'περιγραφη', 'observacoes']);
    const colOrigin = findColumn(headers, ['origin', 'from', 'start', 'αφετηρια', 'origem']);
    const colDest = findColumn(headers, ['destination', 'to', 'end', 'προορισμος', 'destino']);

    for (const { lineNum, cols } of rows) {
      const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : '');

      let rawDate = get(colDate);
      const rawTime = get(colTime);
      if (rawDate && rawTime && !rawDate.includes(':')) {
        rawDate = `${rawDate} ${rawTime}`;
      }
      const dateTime = parseFlexibleDateTime(rawDate);
      if (!dateTime) {
        warnings.push(`Γραμμή ${lineNum}: Μη έγκυρη ημερομηνία («${rawDate || 'κενό'}»).`);
        continue;
      }

      // Allow flat CSV with a record type column to route each row dynamically
      let rowKind: SectionKind = sectionKind;
      if (colRecordType >= 0) {
        const detected = detectFlatEntryType(get(colRecordType));
        if (detected) rowKind = detected as SectionKind;
      }

      if (rowKind === 'refuel') {
        const odo = parseFlexibleNumber(get(colOdo), true);
        let total = parseFlexibleNumber(get(colTotal));
        let liters = parseFlexibleNumber(get(colLiters));
        let price = parseFlexibleNumber(get(colPrice));

        if (total === null && price !== null && liters !== null) total = Math.round(price * liters * 100) / 100;
        if (liters === null && total !== null && price !== null && price > 0) liters = Math.round((total / price) * 100) / 100;
        if (price === null && total !== null && liters !== null && liters > 0) price = Math.round((total / liters) * 1000) / 1000;

        if (odo === null || total === null || liters === null || total <= 0 || liters <= 0) {
          warnings.push(`Γραμμή ${lineNum}: Ελλιπή στοιχεία ανεφοδιασμού (χλμ / κόστος / λίτρα).`);
          continue;
        }

        const fuelTypeId =
          resolver.resolve('fuel_type', get(colFuelType), 'fuel_unleaded_95') ?? 'fuel_unleaded_95';
        const stationId = resolver.resolve('station', get(colStation));
        const paymentMethodId = resolver.resolve('payment_method', get(colPayment));

        const candidate: FuelLog = {
          id: createId('fuel'),
          vehicleId: targetVehicleId,
          dateTime,
          odometerKm: Math.round(odo),
          fuelTypeId,
          pricePerLiter: price ?? Math.round((total / liters) * 1000) / 1000,
          totalCost: Math.round(total * 100) / 100,
          liters: Math.round(liters * 100) / 100,
          isFullTank: parseBool(get(colFull), true),
          stationId,
          driver: get(colDriver) || undefined,
          paymentMethodId,
          notes: get(colNotes) || undefined,
          updatedAt: now,
          syncStatus: 'pending',
          isDemo: false,
        };

        const fp = fuelLogFingerprint(candidate);
        const isDup = existingFuelFps.has(fp);
        if (isDup) {
          duplicateFuelLogs.push(candidate);
        } else {
          existingFuelFps.add(fp);
          newFuelLogs.push(candidate);
        }

        previewRows.push({
          id: candidate.id,
          dateTime: candidate.dateTime,
          kindLabel: ENTRY_VISUAL_META.refuel.label,
          color: ENTRY_VISUAL_META.refuel.color,
          summary: `${formatKm(candidate.odometerKm)} • ${candidate.liters.toFixed(1)} L`,
          valueLabel: formatCurrency(candidate.totalCost),
          status: isDup ? 'duplicate' : 'new',
        });
      } else {
        const odo = parseFlexibleNumber(get(colOdo), true);
        const amount = parseFlexibleNumber(get(colTotal));
        const paymentMethodId = resolver.resolve('payment_method', get(colPayment));

        let categoryId: string | undefined;
        let vendorId: string | undefined;
        const metadata: Record<string, unknown> = {};

        if (rowKind === 'expense') {
          if (amount === null || amount <= 0) {
            warnings.push(`Γραμμή ${lineNum}: Μη έγκυρο ποσό δαπάνης.`);
            continue;
          }
          categoryId = resolver.resolve('expense_type', get(colCategory), 'exp_other');
          if (get(colStation)) metadata.place = get(colStation);
        } else if (rowKind === 'service') {
          if (amount === null || amount < 0) {
            warnings.push(`Γραμμή ${lineNum}: Μη έγκυρο κόστος επισκευής.`);
            continue;
          }
          categoryId = resolver.resolve('service_type', get(colCategory), 'srv_other');
          if (get(colStation)) {
            vendorId = resolver.resolve('workshop', get(colStation));
            metadata.workshopName = get(colStation);
          }
        } else if (rowKind === 'income') {
          if (amount === null || amount <= 0) {
            warnings.push(`Γραμμή ${lineNum}: Μη έγκυρο ποσό εσόδου.`);
            continue;
          }
          categoryId = resolver.resolve('income_type', get(colCategory), 'inc_other');
          if (get(colStation)) metadata.source = get(colStation);
        } else if (rowKind === 'trip') {
          const startOdoVal = parseFlexibleNumber(get(colStartOdo), true);
          let distVal = parseFlexibleNumber(get(colDist));
          if (distVal === null && startOdoVal !== null && odo !== null && odo > startOdoVal) {
            distVal = odo - startOdoVal;
          }
          if (get(colOrigin)) metadata.origin = get(colOrigin);
          if (get(colDest)) metadata.destination = get(colDest);
          if (startOdoVal !== null) metadata.startOdometerKm = Math.round(startOdoVal);
          if (odo !== null) metadata.endOdometerKm = Math.round(odo);
          if (distVal !== null && distVal > 0) metadata.distanceKm = Math.round(distVal * 10) / 10;
          metadata.purpose = 'personal';
        } else if (rowKind === 'odometer') {
          if (odo === null || odo <= 0) {
            warnings.push(`Γραμμή ${lineNum}: Μη έγκυρη ένδειξη χιλιομετρητή.`);
            continue;
          }
        } else {
          continue;
        }

        const candidate: GenericEntry = {
          id: createId(rowKind.slice(0, 3)),
          type: rowKind as EntryType,
          vehicleId: targetVehicleId,
          dateTime,
          odometerKm: odo !== null && odo > 0 ? Math.round(odo) : undefined,
          amount:
            rowKind === 'expense' || rowKind === 'service' || rowKind === 'income'
              ? amount !== null
                ? Math.round(amount * 100) / 100
                : undefined
              : undefined,
          categoryId,
          vendorId,
          paymentMethodId,
          driver: get(colDriver) || undefined,
          notes: get(colNotes) || undefined,
          metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
          updatedAt: now,
          syncStatus: 'pending',
          isDemo: false,
        };

        const fp = genericEntryFingerprint(candidate);
        const isDup = existingEntryFps.has(fp);
        if (isDup) {
          duplicateEntries.push(candidate);
        } else {
          existingEntryFps.add(fp);
          newEntries.push(candidate);
        }

        const meta = ENTRY_VISUAL_META[rowKind];
        previewRows.push({
          id: candidate.id,
          dateTime: candidate.dateTime,
          kindLabel: meta.label,
          color: meta.color,
          summary:
            get(colCategory) ||
            (typeof metadata.origin === 'string' && typeof metadata.destination === 'string'
              ? `${metadata.origin} → ${metadata.destination}`
              : candidate.notes || (candidate.odometerKm ? formatKm(candidate.odometerKm) : '—')),
          valueLabel:
            candidate.amount !== undefined
              ? `${rowKind === 'income' ? '+' : ''}${formatCurrency(candidate.amount)}`
              : typeof metadata.distanceKm === 'number'
                ? formatKm(metadata.distanceKm)
                : candidate.odometerKm !== undefined
                  ? formatKm(candidate.odometerKm)
                  : '—',
          status: isDup ? 'duplicate' : 'new',
        });
      }
    }
  };

  if (hasDrivvoSections) {
    let currentSection: SectionKind = 'ignore';
    let currentHeaders: string[] | null = null;
    let currentRows: Array<{ lineNum: number; cols: string[] }> = [];

    const flush = () => {
      if (currentHeaders && currentRows.length > 0) {
        processTableRows(currentSection, currentHeaders, currentRows);
      }
      currentHeaders = null;
      currentRows = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine) continue;

      if (rawLine.startsWith('##')) {
        flush();
        currentSection = detectSectionKind(rawLine);
        continue;
      }

      const cols = parseCsvLine(rawLine, delimiter);
      if (!currentHeaders) {
        currentHeaders = cols;
      } else {
        currentRows.push({ lineNum: i + 1, cols });
      }
    }
    flush();
  } else {
    // Flat CSV: infer section type from headers
    const headers = parseCsvLine(nonEmpty[0], delimiter);
    const hasLiters = findColumn(headers, ['liters', 'volume', 'λιτρα', 'price per liter', 'τιμη l']) >= 0;
    const hasOrigin = findColumn(headers, ['origin', 'αφετηρια', 'destination', 'προορισμος']) >= 0;
    const hasTotal = findColumn(headers, ['total', 'cost', 'amount', 'ποσο', 'κοστος', 'valor']) >= 0;
    const inferredKind: SectionKind = hasLiters
      ? 'refuel'
      : hasOrigin
        ? 'trip'
        : hasTotal
          ? 'expense'
          : 'odometer';

    const rows: Array<{ lineNum: number; cols: string[] }> = [];
    for (let i = 1; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine) continue;
      rows.push({ lineNum: i + 1, cols: parseCsvLine(rawLine, delimiter) });
    }
    processTableRows(inferredKind, headers, rows);
  }

  return buildAnalysisOutput({
    formatLabel: hasDrivvoSections
      ? 'Drivvo CSV (Πολλαπλές ενότητες)'
      : 'CSV Καταχωρήσεων',
    newVehicles: [],
    newCatalogs: resolver.created,
    newFuelLogs,
    newEntries,
    newReminders: [],
    duplicateFuelLogs,
    duplicateEntries,
    duplicateVehiclesCount: 0,
    duplicateRemindersCount: 0,
    warnings,
    previewRows,
  });
}
