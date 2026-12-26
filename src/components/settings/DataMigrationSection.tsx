import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Eye,
  FileText,
  History,
  RefreshCw,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotes } from '@/context/NotesContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  checkRemoteMigrationStatus,
  createBackupArchive,
  downloadBackupFile,
  executeMigration,
  fetchRemotePreview,
  inspectLocalData,
  type MigrationBackupArchive,
  type MigrationInspection,
  type MigrationPreview,
  type MigrationProgress,
  type MigrationResult,
} from '@/lib/supabase/migrationService';
import { isPhase5MigrationCompleted } from '@/lib/supabase/personalDataService';

export function DataMigrationSection() {
  const auth = useAuth();
  const { refreshNotes } = useNotes();
  const userId = auth?.user?.id;
  const isAuthenticated = auth?.isAuthenticated ?? false;

  const [isMigrated, setIsMigrated] = useState<boolean>(() => isPhase5MigrationCompleted());
  const [inspection, setInspection] = useState<MigrationInspection | null>(null);
  const [isLoadingInspection, setIsLoadingInspection] = useState<boolean>(false);

  // Preview & Modal State
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [previewData, setPreviewData] = useState<MigrationPreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);

  // Backup State
  const [hasDownloadedBackup, setHasDownloadedBackup] = useState<boolean>(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  // Migration Execution State
  const [confirmed, setConfirmed] = useState<boolean>(false);
  const [isMigrating, setIsMigrating] = useState<boolean>(false);
  const [progress, setProgress] = useState<MigrationProgress | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [migrationResult, setMigrationResult] = useState<MigrationResult | null>(null);

  // Load inspection on mount
  useEffect(() => {
    let isMounted = true;
    setIsLoadingInspection(true);

    checkRemoteMigrationStatus()
      .then((migrated) => {
        if (isMounted) setIsMigrated(migrated);
      })
      .catch(() => {});

    inspectLocalData()
      .then((data) => {
        if (isMounted) setInspection(data);
      })
      .catch((err) => {
        logDiagnostic('warn', 'MIGRATION_LOCAL_INSPECT_FAILED', 'Failed to inspect local data for migration.', {
          err,
          meta: { resourceType: 'migration', operation: 'query' },
        });
      })
      .finally(() => {
        if (isMounted) setIsLoadingInspection(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isMigrated]);

  const handleDownloadBackup = async () => {
    try {
      const archive: MigrationBackupArchive = await createBackupArchive(userId);
      downloadBackupFile(archive);
      setHasDownloadedBackup(true);
      setBackupNotice('Backup downloaded successfully! Keep this file in a safe location.');
      setTimeout(() => setBackupNotice(null), 4500);
    } catch (err) {
      alert(`Failed to create backup: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleOpenPreview = async () => {
    if (!userId) {
      alert('Please authenticate to preview remote cloud migration.');
      return;
    }

    setIsLoadingPreview(true);
    setIsPreviewOpen(true);
    setMigrationError(null);

    try {
      const preview = await fetchRemotePreview(userId);
      setPreviewData(preview);
    } catch (err) {
      setMigrationError(err instanceof Error ? err.message : 'Failed to fetch cloud preview');
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleStartMigration = async () => {
    if (!userId) {
      setMigrationError('Authentication session missing. Please sign in or unlock workspace.');
      return;
    }
    if (!confirmed) {
      setMigrationError('Please confirm the migration checkbox before proceeding.');
      return;
    }

    setIsMigrating(true);
    setMigrationError(null);
    setProgress({
      phase: 'inspecting',
      currentStep: 1,
      totalSteps: 11,
      message: 'Preparing local dataset...',
    });

    try {
      const result = await executeMigration(userId, undefined, {
        onProgress: (p) => setProgress(p),
      });

      setMigrationResult(result);
      setIsMigrated(true);
      await refreshNotes();
    } catch (err) {
      logDiagnostic('error', 'MIGRATION_EXECUTION_FAILED', 'Cloud data migration failed.', {
        err,
        meta: { resourceType: 'migration', operation: 'sync' },
      });
      setMigrationError(
        err instanceof Error
          ? err.message
          : 'Migration failed unexpectedly. Your local data remains completely intact.'
      );
    } finally {
      setIsMigrating(false);
    }
  };

  const totalLocalRecords = inspection?.recordCounts.total ?? 0;

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 shadow-soft space-y-6">
      {/* Header & Status Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Cloud Data Migration</h2>
            {isMigrated ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Cloud className="h-3.5 w-3.5" />
                Cloud Synchronized
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Database className="h-3.5 w-3.5" />
                Local Storage (Pre-Migration)
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            {isMigrated
              ? 'Your library is cloud-backed and continuously synchronized with Supabase across your devices.'
              : 'Safely migrate your custom notes, overrides, reading history, and study reviews to your Supabase cloud backend.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-2/40 px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent"
          >
            <Download className="h-3.5 w-3.5 text-accent" />
            <span>Download Backup</span>
          </button>

          {!isMigrated && (
            <button
              type="button"
              onClick={handleOpenPreview}
              disabled={isLoadingPreview || !isAuthenticated}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-lift transition hover:bg-accent/90 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview Migration</span>
            </button>
          )}
        </div>
      </div>

      {backupNotice && (
        <div className="flex items-center gap-2 rounded-xl bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{backupNotice}</span>
        </div>
      )}

      {/* Local Dataset Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
          <div className="flex items-center gap-2 text-muted">
            <FileText className="h-4 w-4 text-accent" />
            <span className="text-xs font-medium">Notes & Overrides</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink">
            {isLoadingInspection ? '...' : (inspection?.recordCounts.customNotes ?? 0) + (inspection?.recordCounts.overrides ?? 0)}
          </p>
          <span className="text-[11px] text-muted">
            {inspection?.recordCounts.customNotes ?? 0} custom, {inspection?.recordCounts.overrides ?? 0} edits
          </span>
        </div>

        <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
          <div className="flex items-center gap-2 text-muted">
            <Star className="h-4 w-4 text-amber-500" />
            <span className="text-xs font-medium">Saved Items</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink">
            {isLoadingInspection ? '...' : (inspection?.recordCounts.favorites ?? 0) + (inspection?.recordCounts.bookmarks ?? 0)}
          </p>
          <span className="text-[11px] text-muted">
            {inspection?.recordCounts.favorites ?? 0} favs, {inspection?.recordCounts.bookmarks ?? 0} marks
          </span>
        </div>

        <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
          <div className="flex items-center gap-2 text-muted">
            <BookOpen className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-medium">Reading Progress</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink">
            {isLoadingInspection ? '...' : inspection?.recordCounts.readingProgress ?? 0}
          </p>
          <span className="text-[11px] text-muted">
            {inspection?.recordCounts.recentViews ?? 0} recent views
          </span>
        </div>

        <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
          <div className="flex items-center gap-2 text-muted">
            <History className="h-4 w-4 text-purple-500" />
            <span className="text-xs font-medium">Study Reviews</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink">
            {isLoadingInspection ? '...' : inspection?.recordCounts.studyReviews ?? 0}
          </p>
          <span className="text-[11px] text-muted">Retention history</span>
        </div>
      </div>

      {/* Migration State Banner */}
      {isMigrated ? (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-xs text-ink">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
          <div>
            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
              Cloud Persistence Active & Authoritative
            </p>
            <p className="mt-1 text-muted leading-relaxed">
              Your personal library has been migrated. All updates, notes, favorites, and revisions are backed by
              Supabase PostgreSQL and synchronized across your authenticated devices. Original local MDX files and
              canonical references remain untouched.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/20 p-4 text-xs text-muted">
          <AlertCircle className="h-4 w-4 shrink-0 text-accent mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-medium text-ink">Safe Migration Guarantee:</span> Your local IndexedDB and localStorage
            records are validated and preserved. Migration uploads your records idempotently and verifies count consistency
            before activating cloud synchronization. No data is deleted from your device.
          </div>
        </div>
      )}

      {/* Migration Preview & Confirmation Modal */}
      {isPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-lift max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-accent" />
                <h3 className="text-base font-bold text-ink">Migration Plan & Preview</h3>
              </div>
              <button
                type="button"
                onClick={() => !isMigrating && setIsPreviewOpen(false)}
                className="rounded-lg p-1 text-muted hover:text-ink transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isLoadingPreview ? (
              <div className="flex flex-col items-center justify-center py-10 gap-3">
                <RefreshCw className="h-6 w-6 animate-spin text-accent" />
                <p className="text-xs text-muted">Inspecting local data and checking remote tables...</p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {/* Comparison Table */}
                <div className="rounded-xl border border-line overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-surface-2/50 text-muted border-b border-line">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium">Data Category</th>
                        <th className="py-2 px-3 text-center font-medium">Local Records</th>
                        <th className="py-2 px-3 text-center font-medium">Existing Remote</th>
                        <th className="py-2 px-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-ink">
                      <tr>
                        <td className="py-2 px-3">Custom Notes</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.customNotes ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.userNotes ?? 0}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Upsert</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Canonical Overrides</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.overrides ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.overrides ?? 0}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Upsert</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Tombstones</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.tombstones ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.tombstones ?? 0}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Sync</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Favorites & Bookmarks</td>
                        <td className="py-2 px-3 text-center font-semibold">
                          {(previewData?.local.recordCounts.favorites ?? 0) + (previewData?.local.recordCounts.bookmarks ?? 0)}
                        </td>
                        <td className="py-2 px-3 text-center text-muted">
                          {(previewData?.remote.favorites ?? 0) + (previewData?.remote.bookmarks ?? 0)}
                        </td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Merge</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Reading Progress</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.readingProgress ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.readingProgress ?? 0}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Upsert</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Study Reviews</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.studyReviews ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.studyReviews ?? 0}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Upsert</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Settings & Sidebar</td>
                        <td className="py-2 px-3 text-center font-semibold">{previewData?.local.recordCounts.settings ?? 0}</td>
                        <td className="py-2 px-3 text-center text-muted">{previewData?.remote.hasSettings ? 'Yes' : 'None'}</td>
                        <td className="py-2 px-3 text-right text-accent font-medium">Sync</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Conflicts/Warnings if any */}
                {previewData?.conflicts && previewData.conflicts.length > 0 && (
                  <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Existing Remote Records Detected</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted">
                      {previewData.conflicts.length} items will be updated with local data. No duplicate records will be created.
                    </p>
                  </div>
                )}

                {/* Progress Bar during migration */}
                {isMigrating && progress && (
                  <div className="rounded-xl border border-line bg-surface-2/30 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-ink">
                      <span>{progress.message}</span>
                      <span>{Math.round((progress.currentStep / progress.totalSteps) * 100)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full bg-accent transition-all duration-300"
                        style={{ width: `${(progress.currentStep / progress.totalSteps) * 100}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Migration Failure Notice */}
                {migrationError && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 p-3.5 text-xs text-danger">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Migration encountered an error</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{migrationError}</p>
                    </div>
                  </div>
                )}

                {/* Migration Success Confirmation */}
                {migrationResult && migrationResult.success && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300 space-y-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      <span>Migration Completed and Verified!</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted">
                      All {totalLocalRecords} records have been uploaded and verified against Supabase. Remote
                      persistence is now active.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsPreviewOpen(false)}
                      className="mt-2 w-full rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-soft hover:bg-emerald-700 transition"
                    >
                      Done
                    </button>
                  </div>
                )}

                {/* Confirmation Checkbox & Start Button */}
                {!migrationResult && (
                  <div className="space-y-4 pt-2">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                        disabled={isMigrating}
                        className="mt-0.5 rounded border-line text-accent focus:ring-accent"
                      />
                      <span className="text-xs text-muted leading-relaxed">
                        I confirm that I want to migrate my local records to Supabase. I understand that my local
                        data will remain intact and Supabase will become the authoritative backend.
                      </span>
                    </label>

                    <div className="flex items-center justify-end gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsPreviewOpen(false)}
                        disabled={isMigrating}
                        className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted hover:text-ink transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleStartMigration}
                        disabled={!confirmed || isMigrating}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-lift hover:bg-accent/90 transition disabled:opacity-50"
                      >
                        {isMigrating ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            <span>Migrating...</span>
                          </>
                        ) : (
                          <>
                            <span>Begin Migration</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
