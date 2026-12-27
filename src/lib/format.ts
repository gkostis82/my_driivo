import { format, parseISO } from 'date-fns';
import { el } from 'date-fns/locale';

const currencyFmt = new Intl.NumberFormat('el-GR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFmt0 = new Intl.NumberFormat('el-GR', {
  maximumFractionDigits: 0,
});

const numberFmt1 = new Intl.NumberFormat('el-GR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const numberFmt2 = new Intl.NumberFormat('el-GR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFmt3 = new Intl.NumberFormat('el-GR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export function formatCurrency(value: number): string {
  return currencyFmt.format(Number.isFinite(value) ? value : 0);
}

export function formatKm(value: number): string {
  return `${numberFmt0.format(Math.round(value))} χλμ`;
}

export function formatNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  if (decimals === 0) return numberFmt0.format(Math.round(value));
  if (decimals === 1) return numberFmt1.format(value);
  if (decimals === 3) return numberFmt3.format(value);
  return numberFmt2.format(value);
}

export function formatLiters(value: number): string {
  return `${numberFmt2.format(value)} L`;
}

export function formatPricePerLiter(value: number): string {
  return `${numberFmt3.format(value)} €/L`;
}

export function formatConsumption(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${numberFmt2.format(value)} L/100km`;
}

export function formatDateShort(iso: string): string {
  try {
    return format(parseISO(iso), 'dd MMM yyyy', { locale: el });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    return format(parseISO(iso), 'dd MMM yyyy, HH:mm', { locale: el });
  } catch {
    return iso;
  }
}

export function formatTime(iso: string): string {
  try {
    return format(parseISO(iso), 'HH:mm', { locale: el });
  } catch {
    return '';
  }
}

export function formatWeekdayDay(iso: string): { day: string; weekday: string; monthShort: string } {
  try {
    const d = parseISO(iso);
    return {
      day: format(d, 'dd', { locale: el }),
      weekday: format(d, 'EEE', { locale: el }).replace('.', ''),
      monthShort: format(d, 'MMM', { locale: el }).replace('.', ''),
    };
  } catch {
    return { day: '--', weekday: '', monthShort: '' };
  }
}

export function formatMonthTitle(monthKey: string): string {
  try {
    const [year, month] = monthKey.split('-').map(Number);
    const d = new Date(year, (month || 1) - 1, 1);
    const raw = format(d, 'LLLL yyyy', { locale: el });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return monthKey;
  }
}

export function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseLocaleDecimal(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function csvEscape(value: string | number | boolean | null | undefined): string {
  if (value == null) return '';
  const s = String(value);
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
