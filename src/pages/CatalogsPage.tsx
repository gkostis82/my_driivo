import { useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogKind,
  FuelLog,
  GenericEntry,
  Vehicle,
} from '../types/models';
import {
  CATALOG_COLOR_PALETTE,
  CATALOG_KINDS,
  countCatalogUsage,
} from '../lib/catalogMeta';
import {
  reorderCatalogItems,
  saveCatalogItem,
  softDeleteCatalogItem,
  toggleCatalogItemActive,
} from '../db/operations';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from '../components/SheetModal';

interface CatalogsPageProps {
  catalogs: CatalogItem[];
  vehicles: Vehicle[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  autoSyncEnabled: boolean;
}

export function CatalogsPage({
  catalogs,
  vehicles,
  fuelLogs,
  entries,
  autoSyncEnabled,
}: CatalogsPageProps) {
  const navigate = useNavigate();
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { showToast, setIsSyncing } = useAppStore();

  const [activeKind, setActiveKind] = useState<CatalogKind>('fuel_type');

  // Create/Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemColor, setItemColor] = useState('#006978');
  const [itemSortOrder, setItemSortOrder] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeMeta =
    CATALOG_KINDS.find((k) => k.kind === activeKind) ?? CATALOG_KINDS[0];

  const itemsForKind = useMemo(
    () =>
      catalogs
        .filter((c) => !c.deletedAt && c.kind === activeKind)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'el')),
    [catalogs, activeKind]
  );

  const usageById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of itemsForKind) {
      map.set(item.id, countCatalogUsage(item, fuelLogs, entries, vehicles));
    }
    return map;
  }, [itemsForKind, fuelLogs, entries, vehicles]);

  const triggerSyncIfEnabled = () => {
    if (autoSyncEnabled && navigator.onLine) {
      setIsSyncing(true);
      runSyncNow().finally(() => setIsSyncing(false));
    }
  };

  const selectTab = (kind: CatalogKind, idx: number) => {
    setActiveKind(kind);
    tabRefs.current[idx]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % CATALOG_KINDS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + CATALOG_KINDS.length) % CATALOG_KINDS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CATALOG_KINDS.length - 1;
    else return;

    e.preventDefault();
    selectTab(CATALOG_KINDS[nextIdx].kind, nextIdx);
    tabRefs.current[nextIdx]?.focus();
  };

  const openNewForm = () => {
    setEditingItem(null);
    setItemName('');
    setItemColor(activeMeta.accent);
    const nextOrder =
      itemsForKind.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1;
    setItemSortOrder(String(nextOrder));
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: CatalogItem) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemColor(item.color || activeMeta.accent);
    setItemSortOrder(String(item.sortOrder));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmed = itemName.trim();
    if (!trimmed) {
      setFormError('Εισαγάγετε όνομα στοιχείου.');
      return;
    }

    const dup = itemsForKind.find(
      (c) =>
        c.id !== editingItem?.id &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setFormError(`Υπάρχει ήδη στοιχείο με το όνομα «${dup.name}» σε αυτή την κατηγορία.`);
      return;
    }

    const parsedOrder = itemSortOrder.trim() ? Number(itemSortOrder.trim()) : undefined;

    setSaving(true);
    try {
      await saveCatalogItem({
        id: editingItem?.id,
        kind: activeKind,
        name: trimmed,
        color: itemColor,
        sortOrder:
          parsedOrder !== undefined && Number.isFinite(parsedOrder) && parsedOrder > 0
            ? Math.round(parsedOrder)
            : undefined,
      });
      showToast(
        editingItem
          ? `Το στοιχείο «${trimmed}» ενημερώθηκε.`
          : `Προστέθηκε «${trimmed}» στην κατηγορία ${activeMeta.label}.`
      );
      setFormOpen(false);
      triggerSyncIfEnabled();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Σφάλμα αποθήκευσης.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: CatalogItem) => {
    const next = !item.isActive;
    await toggleCatalogItemActive(item.id, next);
    showToast(
      next
        ? `Ενεργοποιήθηκε: ${item.name}`
        : `Απενεργοποιήθηκε: ${item.name} (παραμένει στο ιστορικό)`,
      'info'
    );
    triggerSyncIfEnabled();
  };

  const handleMove = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= itemsForKind.length) return;
    const ids = itemsForKind.map((c) => c.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(targetIdx, 0, moved);
    await reorderCatalogItems(ids);
    triggerSyncIfEnabled();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteCatalogItem(deleteTarget.id);
      showToast(`Διαγράφηκε το στοιχείο «${deleteTarget.name}».`, 'info');
      setDeleteTarget(null);
      triggerSyncIfEnabled();
    } finally {
      setDeleting(false);
    }
  };

  const deleteUsage = deleteTarget ? usageById.get(deleteTarget.id) ?? 0 : 0;
  const formId = `${baseId}-cat-form`;

  return (
    <div className="max-w-4xl mx-auto pb-28 lg:pb-12">
      {/* Header */}
      <div className="px-3.5 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/more')}
            aria-label="Επιστροφή στις ρυθμίσεις"
            className="w-9 h-9 rounded-full bg-card border border-subtle flex items-center justify-center text-secondary hover:text-primary shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-primary truncate">
              Προσαρμόσιμοι Κατάλογοι
            </h1>
            <p className="text-xs text-muted truncate">
              Διαχείριση επιλογών για φόρμες, χρώματα & σειρά εμφάνισης
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-petrol hover:brightness-110 text-white text-xs font-bold shadow-xs shrink-0 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Νέο</span>
        </button>
      </div>

      {/* Sticky 7-Category Tabs Bar */}
      <div className="sticky top-16 z-20 bg-nav border-y border-subtle">
        <div
          role="tablist"
          aria-label="Κατηγορίες καταλόγων"
          className="flex overflow-x-auto no-scrollbar px-2 sm:px-4 snap-x"
        >
          {CATALOG_KINDS.map((k, idx) => {
            const Icon = k.icon;
            const selected = k.kind === activeKind;
            return (
              <button
                key={k.kind}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${k.kind}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(k.kind, idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative shrink-0 snap-start flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-[13px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
                  selected ? 'text-primary' : 'text-muted hover:text-primary'
                }`}
              >
                <Icon
                  className="w-4 h-4 shrink-0"
                  style={{ color: selected ? k.accent : undefined }}
                />
                <span>{k.label}</span>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full"
                    style={{ backgroundColor: k.accent }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Category Panel */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeKind}`}
        className="px-3.5 sm:px-5 pt-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 text-xs text-secondary px-1">
          <span>
            <strong className="text-primary">{activeMeta.label}</strong> •{' '}
            {itemsForKind.filter((c) => c.isActive).length} ενεργά / {itemsForKind.length}{' '}
            σύνολο
          </span>
          <span className="text-[11px] text-muted hidden sm:inline">
            Τα ανενεργά κρύβονται από νέες φόρμες αλλά μένουν στο Ιστορικό
          </span>
        </div>

        {itemsForKind.length === 0 ? (
          <div className="bg-card rounded-3xl border border-subtle p-8 text-center space-y-3">
            <activeMeta.icon className="w-9 h-9 text-muted mx-auto" />
            <div className="text-sm font-bold text-primary">
              Κανένα στοιχείο στην κατηγορία «{activeMeta.label}»
            </div>
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-petrol text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>Προσθήκη στοιχείου</span>
            </button>
          </div>
        ) : (
          <div className="bg-card rounded-2xl border border-subtle divide-y divide-[var(--border-subtle)] overflow-hidden">
            {itemsForKind.map((item, idx) => {
              const usage = usageById.get(item.id) ?? 0;
              const color = item.color || activeMeta.accent;

              return (
                <div
                  key={item.id}
                  className={`p-3 sm:p-3.5 flex items-center justify-between gap-2.5 transition-opacity ${
                    item.isActive ? '' : 'opacity-65 bg-elevated/40'
                  }`}
                >
                  {/* Left: Color Badge & Name */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-white text-xs font-bold shadow-xs"
                      style={{ backgroundColor: color }}
                    >
                      {item.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm text-primary truncate">
                          {item.name}
                        </span>
                        {!item.isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-500/15 text-secondary">
                            Ανενεργό
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted">
                        Σειρά #{item.sortOrder}
                        {usage > 0 ? ` • ${usage} ${usage === 1 ? 'χρήση' : 'χρήσεις'}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Right: Reorder, Toggle, Edit, Delete */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`Μετακίνηση «${item.name}» επάνω`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:bg-elevated disabled:opacity-30"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === itemsForKind.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`Μετακίνηση «${item.name}» κάτω`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:bg-elevated disabled:opacity-30"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>

                    {/* Active Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.isActive}
                      aria-label={`${item.isActive ? 'Απενεργοποίηση' : 'Ενεργοποίηση'} ${item.name}`}
                      onClick={() => handleToggleActive(item)}
                      className={`relative mx-1 w-10 h-6 rounded-full transition-colors shrink-0 ${
                        item.isActive
                          ? 'bg-[#006978]'
                          : 'bg-slate-400/50 dark:bg-slate-600'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          item.isActive ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      aria-label={`Επεξεργασία ${item.name}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:bg-elevated hover:text-primary"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Διαγραφή ${item.name}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/12"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Catalog Item Modal */}
      <SheetModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editingItem
            ? `Επεξεργασία — ${activeMeta.singularLabel}`
            : `Νέο στοιχείο — ${activeMeta.singularLabel}`
        }
        subtitle={`Κατηγορία: ${activeMeta.label}`}
        maxWidthClass="md:max-w-md"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
            >
              Ακύρωση
            </button>
            <button
              type="submit"
              form={formId}
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-petrol hover:brightness-110 text-white font-bold text-sm disabled:opacity-60"
            >
              {saving ? 'Αποθήκευση...' : editingItem ? 'Ενημέρωση' : 'Προσθήκη'}
            </button>
          </div>
        }
      >
        <form id={formId} onSubmit={handleSaveForm} className="space-y-4" noValidate>
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Live Badge Preview */}
          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-elevated border border-subtle">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0"
              style={{ backgroundColor: itemColor }}
            >
              {(itemName.trim() || activeMeta.singularLabel).charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] text-muted">Προεπισκόπηση badge</div>
              <span
                className="inline-block mt-0.5 text-xs font-semibold px-2.5 py-0.5 rounded-full"
                style={{ backgroundColor: `${itemColor}20`, color: itemColor }}
              >
                {itemName.trim() || activeMeta.singularLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor={`${baseId}-item-name`}
                className="block text-xs font-semibold text-secondary mb-1"
              >
                Όνομα *
              </label>
              <input
                id={`${baseId}-item-name`}
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder={activeMeta.placeholder}
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm font-semibold outline-none focus:border-[#006978]"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-item-order`}
                className="block text-xs font-semibold text-secondary mb-1"
              >
                Σειρά
              </label>
              <input
                id={`${baseId}-item-order`}
                type="text"
                inputMode="numeric"
                value={itemSortOrder}
                onChange={(e) => setItemSortOrder(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm text-center font-semibold outline-none focus:border-[#006978]"
              />
            </div>
          </div>

          {/* Color Palette Picker */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-secondary">Χρώμα badge</legend>
            <div className="grid grid-cols-8 gap-2">
              {CATALOG_COLOR_PALETTE.map((hex) => {
                const selected = itemColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Επιλογή χρώματος ${hex}`}
                    aria-pressed={selected}
                    onClick={() => setItemColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-white transition-transform ${
                      selected ? 'scale-110 ring-2 ring-offset-2 ring-[var(--text-primary)]' : 'hover:scale-105'
                    }`}
                  >
                    {selected && <Check className="w-4 h-4" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>
      </SheetModal>

      {/* Safe Soft-Delete Confirmation Modal */}
      <SheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Διαγραφή στοιχείου καταλόγου"
        subtitle={deleteTarget?.name}
        maxWidthClass="md:max-w-md"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
            >
              Ακύρωση
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>{deleting ? 'Διαγραφή...' : 'Διαγραφή'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {deleteUsage > 0 ? (
            <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Χρησιμοποιείται ήδη σε {deleteUsage}{' '}
                  {deleteUsage === 1 ? 'εγγραφή' : 'εγγραφές'}
                </div>
                <p className="mt-1 leading-snug">
                  Αν θέλετε να κρυφτεί από τις νέες φόρμες αλλά να διατηρείται το όνομά του
                  στο παλιό Ιστορικό, προτιμήστε την <strong>Απενεργοποίηση</strong>. Η
                  διαγραφή γίνεται ως ασφαλές soft-delete (συγχρονίζεται με Google Sheets).
                </p>
              </div>
            </div>
          ) : (
            <p className="text-secondary leading-relaxed">
              Το στοιχείο «<strong className="text-primary">{deleteTarget?.name}</strong>»
              δεν χρησιμοποιείται σε καμία ενεργή εγγραφή. Να διαγραφεί (soft-delete);
            </p>
          )}

          {deleteUsage > 0 && deleteTarget && deleteTarget.isActive && (
            <button
              type="button"
              onClick={async () => {
                await handleToggleActive(deleteTarget);
                setDeleteTarget(null);
              }}
              className="w-full py-2.5 px-3 rounded-xl border border-strong text-primary font-semibold hover:bg-elevated"
            >
              Απενεργοποίηση αντί για διαγραφή (συνιστάται)
            </button>
          )}
        </div>
      </SheetModal>
    </div>
  );
}
