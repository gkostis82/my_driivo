import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, Loader2, RefreshCw } from 'lucide-react';
import type { SyncConfig } from '../types/models';
import { updateSyncConfig } from '../db/operations';
import { GoogleSheetsAdapter } from '../sync/googleSheetsAdapter';
import { runSyncNow } from '../sync/syncEngine';
import { formatDateTime } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface SyncSettingsSheetProps {
  syncConfig: SyncConfig;
  pendingCount: number;
}

export function SyncSettingsSheet({ syncConfig, pendingCount }: SyncSettingsSheetProps) {
  const { syncSheetOpen, setSyncSheetOpen, showToast, setIsSyncing, isSyncing } = useAppStore();
  const [scriptUrl, setScriptUrl] = useState(syncConfig.scriptUrl);
  const [secretToken, setSecretToken] = useState(syncConfig.secretToken);
  const [autoSync, setAutoSync] = useState(syncConfig.autoSync);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (syncSheetOpen) {
      setScriptUrl(syncConfig.scriptUrl);
      setSecretToken(syncConfig.secretToken);
      setAutoSync(syncConfig.autoSync);
      setTestResult(null);
    }
  }, [syncSheetOpen, syncConfig]);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const adapter = new GoogleSheetsAdapter({ scriptUrl, secretToken });
      const res = await adapter.ping();
      if (res.ok) {
        setTestResult({
          ok: true,
          msg: `Επιτυχής σύνδεση${res.sheetTitle ? ` με «${res.sheetTitle}»` : ''}!`,
        });
      } else {
        setTestResult({ ok: false, msg: res.error || 'Αποτυχία σύνδεσης.' });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Σφάλμα δικτύου κατά τη δοκιμή.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scriptUrl.trim();
    await updateSyncConfig({
      provider: cleaned ? 'google_sheets' : 'none',
      scriptUrl: cleaned,
      secretToken: secretToken.trim(),
      autoSync,
      lastError: null,
    });
    showToast(
      cleaned
        ? 'Αποθηκεύτηκε η σύνδεση Google Sheets.'
        : 'Απενεργοποιήθηκε ο συγχρονισμός cloud.'
    );
    setSyncSheetOpen(false);
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    const res = await runSyncNow();
    setIsSyncing(false);
    if (res.ok) {
      showToast(`Συγχρονίστηκαν ${res.pushed} αποστολές / ${res.pulled} λήψεις.`);
    } else {
      showToast(res.error || 'Αποτυχία συγχρονισμού.', 'error');
    }
  };

  return (
    <SheetModal
      open={syncSheetOpen}
      onClose={() => setSyncSheetOpen(false)}
      title="Συγχρονισμός Google Sheets"
      subtitle="Offline-first αποθήκευση στο IndexedDB + Google Apps Script"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="p-3.5 rounded-2xl bg-elevated border border-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-primary flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
              <span>Εκκρεμείς αλλαγές: {pendingCount}</span>
            </div>
            <div className="text-[11px] text-muted mt-0.5 truncate">
              {syncConfig.lastSyncAt
                ? `Τελευταίος συγχρονισμός: ${formatDateTime(syncConfig.lastSyncAt)}`
                : 'Δεν έχει γίνει ακόμα συγχρονισμός'}
            </div>
            {syncConfig.lastError && (
              <div className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                {syncConfig.lastError}
              </div>
            )}
          </div>
          {syncConfig.provider === 'google_sheets' && syncConfig.scriptUrl && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={handleSyncNow}
              className="px-3 py-2 rounded-xl bg-petrol text-white text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 disabled:opacity-60 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Τώρα</span>
            </button>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-secondary mb-1">
            Google Apps Script Web App URL
          </label>
          <input
            type="url"
            value={scriptUrl}
            onChange={(e) => setScriptUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-secondary mb-1">
            Μυστικό Token (προαιρετικό)
          </label>
          <input
            type="password"
            value={secretToken}
            onChange={(e) => setSecretToken(e.target.value)}
            placeholder="SECRET_TOKEN από Script Properties"
            className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-[#006978]"
          />
        </div>

        <label className="flex items-center justify-between gap-3 py-1">
          <div>
            <div className="text-sm font-medium text-primary">Αυτόματος συγχρονισμός</div>
            <div className="text-xs text-muted">Όταν επανέρχεται η σύνδεση στο διαδίκτυο</div>
          </div>
          <input
            type="checkbox"
            checked={autoSync}
            onChange={(e) => setAutoSync(e.target.checked)}
            className="w-5 h-5 accent-[#006978]"
          />
        </label>

        {testResult && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
              testResult.ok
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-red-500/15 text-red-700 dark:text-red-300'
            }`}
          >
            {testResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{testResult.msg}</span>
          </div>
        )}

        <div className="p-3.5 rounded-2xl bg-petrol-soft text-xs text-secondary leading-relaxed">
          <div className="font-semibold text-primary mb-1">Γρήγορες οδηγίες setup</div>
          <ol className="list-decimal pl-4 space-y-0.5">
            <li>Δημιουργήστε ένα νέο Google Sheet &rarr; Extensions &rarr; Apps Script.</li>
            <li>Επικολλήστε το αρχείο <code>google-apps-script/Code.gs</code> από το repo.</li>
            <li>Κάντε Deploy &rarr; New deployment &rarr; Web app (Execute as: Me, Access: Anyone).</li>
            <li>Επικολλήστε το URL παραπάνω και πατήστε «Δοκιμή».</li>
          </ol>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={!scriptUrl.trim() || testing}
            onClick={handleTest}
            className="px-4 py-2.5 rounded-xl border border-subtle text-primary text-sm font-medium hover:bg-elevated disabled:opacity-50 flex items-center gap-1.5"
          >
            {testing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Δοκιμή</span>
          </button>
          <button
            type="submit"
            className="flex-1 py-2.5 rounded-xl bg-petrol text-white text-sm font-semibold hover:brightness-110"
          >
            Αποθήκευση ρυθμίσεων
          </button>
        </div>
      </form>
    </SheetModal>
  );
}
