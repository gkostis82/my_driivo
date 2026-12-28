import { create } from 'zustand';
import type {
  FuelLog,
  GenericEntry,
  Reminder,
  ReminderTemplateKey,
  ThemeMode,
} from '../types/models';
import type { ActiveEntryFormType } from '../lib/entryMeta';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'error';
}

interface AppUIState {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  activeVehicleId: string | null;
  searchOpen: boolean;
  searchQuery: string;
  quickAddOpen: boolean;
  vehiclePickerOpen: boolean;
  exportSheetOpen: boolean;
  importSheetOpen: boolean;
  demoCleanupOpen: boolean;
  syncSheetOpen: boolean;
  refuelSheetOpen: boolean;
  editingFuelLog: FuelLog | null;
  entrySheetType: ActiveEntryFormType | null;
  editingEntry: GenericEntry | null;
  reminderSheetOpen: boolean;
  editingReminder: Reminder | null;
  reminderInitialTemplate: ReminderTemplateKey | null;
  isSyncing: boolean;
  isOnline: boolean;
  toast: ToastMessage | null;

  setTheme: (theme: ThemeMode) => void;
  setActiveVehicleId: (id: string | null) => void;
  setSearchOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  setQuickAddOpen: (open: boolean) => void;
  setVehiclePickerOpen: (open: boolean) => void;
  setExportSheetOpen: (open: boolean) => void;
  setImportSheetOpen: (open: boolean) => void;
  setDemoCleanupOpen: (open: boolean) => void;
  setSyncSheetOpen: (open: boolean) => void;
  openNewRefuel: () => void;
  openEditRefuel: (log: FuelLog) => void;
  closeRefuelSheet: () => void;
  openNewEntry: (type: ActiveEntryFormType) => void;
  openEditEntry: (entry: GenericEntry) => void;
  closeEntrySheet: () => void;
  openNewReminder: (templateKey?: ReminderTemplateKey | null) => void;
  openEditReminder: (reminder: Reminder) => void;
  closeReminderSheet: () => void;
  setIsSyncing: (val: boolean) => void;
  setIsOnline: (val: boolean) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  clearToast: () => void;
}

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyThemeToDocument(mode: ThemeMode): 'light' | 'dark' {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
  }
  try {
    localStorage.setItem('my_driivo_theme', mode);
  } catch {
    // ignore storage errors
  }
  return resolved;
}

let toastCounter = 1;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function initialThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem('my_driivo_theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'system';
}

const initMode = initialThemeMode();

export const useAppStore = create<AppUIState>((set) => ({
  theme: initMode,
  resolvedTheme: resolveTheme(initMode),
  activeVehicleId: null,
  searchOpen: false,
  searchQuery: '',
  quickAddOpen: false,
  vehiclePickerOpen: false,
  exportSheetOpen: false,
  importSheetOpen: false,
  demoCleanupOpen: false,
  syncSheetOpen: false,
  refuelSheetOpen: false,
  editingFuelLog: null,
  entrySheetType: null,
  editingEntry: null,
  reminderSheetOpen: false,
  editingReminder: null,
  reminderInitialTemplate: null,
  isSyncing: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  toast: null,

  setTheme: (theme) => {
    const resolvedTheme = applyThemeToDocument(theme);
    set({ theme, resolvedTheme });
  },
  setActiveVehicleId: (activeVehicleId) => set({ activeVehicleId }),
  setSearchOpen: (searchOpen) =>
    set((s) => ({ searchOpen, searchQuery: searchOpen ? s.searchQuery : '' })),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),
  setVehiclePickerOpen: (vehiclePickerOpen) => set({ vehiclePickerOpen }),
  setExportSheetOpen: (exportSheetOpen) => set({ exportSheetOpen }),
  setImportSheetOpen: (importSheetOpen) => set({ importSheetOpen }),
  setDemoCleanupOpen: (demoCleanupOpen) => set({ demoCleanupOpen }),
  setSyncSheetOpen: (syncSheetOpen) => set({ syncSheetOpen }),
  openNewRefuel: () =>
    set({ quickAddOpen: false, refuelSheetOpen: true, editingFuelLog: null }),
  openEditRefuel: (editingFuelLog) =>
    set({ quickAddOpen: false, refuelSheetOpen: true, editingFuelLog }),
  closeRefuelSheet: () => set({ refuelSheetOpen: false, editingFuelLog: null }),
  openNewEntry: (entrySheetType) =>
    set({ quickAddOpen: false, entrySheetType, editingEntry: null }),
  openEditEntry: (editingEntry) => {
    const t = editingEntry.type;
    if (t === 'expense' || t === 'service' || t === 'income' || t === 'trip' || t === 'odometer') {
      set({ quickAddOpen: false, entrySheetType: t, editingEntry });
    }
  },
  closeEntrySheet: () => set({ entrySheetType: null, editingEntry: null }),
  openNewReminder: (templateKey = null) =>
    set({
      quickAddOpen: false,
      reminderSheetOpen: true,
      editingReminder: null,
      reminderInitialTemplate: templateKey ?? null,
    }),
  openEditReminder: (editingReminder) =>
    set({
      quickAddOpen: false,
      reminderSheetOpen: true,
      editingReminder,
      reminderInitialTemplate: null,
    }),
  closeReminderSheet: () =>
    set({
      reminderSheetOpen: false,
      editingReminder: null,
      reminderInitialTemplate: null,
    }),
  setIsSyncing: (isSyncing) => set({ isSyncing }),
  setIsOnline: (isOnline) => set({ isOnline }),
  showToast: (text, tone = 'success') => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = toastCounter++;
    set({ toast: { id, text, tone } });
    toastTimer = setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s));
    }, 3200);
  },
  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },
}));
