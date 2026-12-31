import { useCallback, useEffect, useMemo, useState } from 'react';
import { Header } from './components/Header';
import { OverviewView } from './components/OverviewView';
import { FormBuilderView } from './components/FormBuilderView';
import { RecordView } from './components/RecordView';
import { DatasetView } from './components/DatasetView';
import { ReviewPanel } from './components/ReviewPanel';
import type {
  AppView,
  CellFlag,
  CellValue,
  DraftObservation,
  GpsLocation,
  ObservationLanguage,
  ObservationRow,
  PendingObservation,
  Study,
} from './types';
import { createDemoRows, createDemoStudy, DEMO_STUDY_ID } from './data/demoStudy';
import { buildFormFromDescription, extractObservationFromInput } from './services/api';
import {
  deletePendingObservation,
  deleteRow,
  deleteStudy,
  getStoredActiveStudyId,
  loadAllStudies,
  loadPendingForStudy,
  loadRowsForStudy,
  savePendingObservation,
  saveRow,
  saveRowsBatch,
  saveStudy,
  setStoredActiveStudyId,
} from './services/storage';
import { makeCsvFilename, serializeStudyRowsToCsv } from './utils/csv';
import { normalizeRowValues, validateObservation } from './utils/validation';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [studies, setStudies] = useState<Study[]>([]);
  const [activeStudyId, setActiveStudyId] = useState<string | null>(null);
  const [rows, setRows] = useState<ObservationRow[]>([]);
  const [pendingItems, setPendingItems] = useState<PendingObservation[]>([]);
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [draft, setDraft] = useState<DraftObservation | null>(null);

  const [isHydrating, setIsHydrating] = useState(true);
  const [isBuildingForm, setIsBuildingForm] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3200);
  }, []);

  const activeStudy = useMemo(
    () => studies.find((s) => s.id === activeStudyId) ?? null,
    [studies, activeStudyId]
  );

  const flaggedCount = useMemo(
    () => rows.filter((row) => row.flags.length > 0).length,
    [rows]
  );

  // Hydrate studies from IndexedDB on boot.
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const storedStudies = await loadAllStudies();
        if (!mounted) return;
        setStudies(storedStudies);

        const storedActiveId = getStoredActiveStudyId();
        const chosenId =
          storedStudies.find((s) => s.id === storedActiveId)?.id ??
          storedStudies[0]?.id ??
          null;

        if (chosenId) {
          setActiveStudyId(chosenId);
          const [studyRows, studyPending] = await Promise.all([
            loadRowsForStudy(chosenId),
            loadPendingForStudy(chosenId),
          ]);
          if (!mounted) return;
          setRows(studyRows);
          setPendingItems(studyPending);
        }
      } finally {
        if (mounted) setIsHydrating(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Track online/offline state for the pending observation queue.
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const loadStudyContext = useCallback(async (studyId: string) => {
    setActiveStudyId(studyId);
    setStoredActiveStudyId(studyId);
    setDraft(null);
    setProcessError(null);
    setBuildError(null);
    const [studyRows, studyPending] = await Promise.all([
      loadRowsForStudy(studyId),
      loadPendingForStudy(studyId),
    ]);
    setRows(studyRows);
    setPendingItems(studyPending);
  }, []);

  const handleLoadDemo = async () => {
    const existing = studies.find((s) => s.id === DEMO_STUDY_ID);
    if (existing) {
      await loadStudyContext(existing.id);
      setActiveView('dataset');
      showToast('Water point demo loaded.');
      return;
    }

    const demoStudy = createDemoStudy();
    const demoRows = createDemoRows(demoStudy);
    await saveStudy(demoStudy);
    await saveRowsBatch(demoRows);

    setStudies((prev) => [demoStudy, ...prev]);
    setActiveStudyId(demoStudy.id);
    setStoredActiveStudyId(demoStudy.id);
    setRows(demoRows.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt)));
    setPendingItems([]);
    setDraft(null);
    setBuildError(null);
    setActiveView('dataset');
    showToast('Loaded Community Water Point Survey demo with 4 sample rows.');
  };

  const handleDraftStudy = async (description: string) => {
    setIsBuildingForm(true);
    setBuildError(null);
    try {
      const result = await buildFormFromDescription(description);
      const now = new Date().toISOString();
      const newStudy: Study = {
        id: makeId('study'),
        title: result.title,
        description,
        fields: result.fields,
        createdAt: now,
        updatedAt: now,
        approvedAt: null,
      };
      await saveStudy(newStudy);
      setStudies((prev) => [newStudy, ...prev]);
      setActiveStudyId(newStudy.id);
      setStoredActiveStudyId(newStudy.id);
      setRows([]);
      setPendingItems([]);
      setDraft(null);
      setActiveView('form');
      showToast(`Drafted "${newStudy.title}" with ${newStudy.fields.length} fields.`);
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : 'Could not draft the study form right now.'
      );
    } finally {
      setIsBuildingForm(false);
    }
  };

  const handleRedraftFields = async (description: string) => {
    if (!activeStudy) return;
    setIsBuildingForm(true);
    setBuildError(null);
    try {
      const result = await buildFormFromDescription(description);
      const updated: Study = {
        ...activeStudy,
        title: result.title || activeStudy.title,
        description,
        fields: result.fields,
        updatedAt: new Date().toISOString(),
      };
      await saveStudy(updated);
      setStudies((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      showToast(`Redrafted ${updated.fields.length} fields.`);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Could not redraft fields.');
    } finally {
      setIsBuildingForm(false);
    }
  };

  const handleSaveStudy = async (updatedStudy: Study) => {
    await saveStudy(updatedStudy);
    setStudies((prev) => prev.map((s) => (s.id === updatedStudy.id ? updatedStudy : s)));
    // Re-validate existing confirmed rows against updated rules so flag counts stay exact.
    const recheckedRows = rows.map((row) => ({
      ...row,
      flags: validateObservation(row.values, updatedStudy.fields),
    }));
    await saveRowsBatch(recheckedRows);
    setRows(recheckedRows);
  };

  const handleApproveAndRecord = async (updatedStudy: Study) => {
    await handleSaveStudy(updatedStudy);
    setActiveView('record');
    showToast('Form approved. Ready to record.');
  };

  const handleDeleteStudy = async (studyId: string) => {
    await deleteStudy(studyId);
    const remaining = studies.filter((s) => s.id !== studyId);
    setStudies(remaining);
    if (activeStudyId === studyId) {
      const next = remaining[0]?.id ?? null;
      if (next) {
        await loadStudyContext(next);
      } else {
        setActiveStudyId(null);
        setStoredActiveStudyId(null);
        setRows([]);
        setPendingItems([]);
        setDraft(null);
        setActiveView('overview');
      }
    }
    showToast('Study removed from this device.');
  };

  const processPendingItem = async (item: PendingObservation, isSample = false) => {
    if (!activeStudy) return;
    setIsProcessing(true);
    setProcessError(null);

    const processingItem: PendingObservation = {
      ...item,
      status: 'processing',
      lastError: undefined,
    };
    setPendingItems((prev) => [
      processingItem,
      ...prev.filter((p) => p.id !== item.id),
    ]);

    try {
      const res = await extractObservationFromInput({
        mode: item.mode,
        language: item.language,
        fields: activeStudy.fields,
        audioBase64: item.audioBase64,
        mimeType: item.mimeType,
        textNote: item.textNote,
      });

      const normalizedValues = normalizeRowValues(res.values, activeStudy.fields);
      const flags = validateObservation(normalizedValues, activeStudy.fields);

      setDraft({
        id: makeId('draft'),
        pendingId: item.id,
        studyId: activeStudy.id,
        transcript: res.transcript || item.textNote || '',
        rawEntries: res.values,
        values: normalizedValues,
        flags,
        source: isSample ? 'sample' : item.mode,
        language: item.language,
        audioBase64: item.audioBase64,
        mimeType: item.mimeType,
        location: item.location,
        recordedAt: item.createdAt,
        processingMs: res.processingMs,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not extract observation. Saved locally.';
      const failedItem: PendingObservation = {
        ...item,
        status: 'error',
        lastError: message,
      };
      await savePendingObservation(failedItem);
      setPendingItems((prev) => [
        failedItem,
        ...prev.filter((p) => p.id !== item.id),
      ]);
      setProcessError(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmitObservation = async (input: {
    mode: 'audio' | 'text';
    language: ObservationLanguage;
    audioBase64?: string;
    mimeType?: string;
    durationSeconds?: number;
    textNote?: string;
    location?: GpsLocation | null;
    isSample?: boolean;
  }) => {
    if (!activeStudy) return;

    // Persist immediately in IndexedDB before calling Gemini so zero data is ever lost.
    const pendingItem: PendingObservation = {
      id: makeId('pend'),
      studyId: activeStudy.id,
      mode: input.mode,
      audioBase64: input.audioBase64,
      mimeType: input.mimeType,
      durationSeconds: input.durationSeconds,
      textNote: input.textNote,
      language: input.language,
      location: input.location ?? null,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    await savePendingObservation(pendingItem);
    setPendingItems((prev) => [pendingItem, ...prev]);

    if (!navigator.onLine) {
      setProcessError(null);
      showToast('Saved locally. Process when back online.');
      return;
    }

    await processPendingItem(pendingItem, input.isSample);
  };

  const handleDeletePending = async (id: string) => {
    await deletePendingObservation(id);
    setPendingItems((prev) => prev.filter((p) => p.id !== id));
    showToast('Removed pending item.');
  };

  const handleUpdateDraft = (values: Record<string, CellValue>, flags: CellFlag[]) => {
    setDraft((prev) => (prev ? { ...prev, values, flags } : null));
  };

  const handleConfirmDraft = async () => {
    if (!draft || !activeStudy) return;
    const now = new Date().toISOString();
    const row: ObservationRow = {
      id: makeId('row'),
      studyId: activeStudy.id,
      values: draft.values,
      transcript: draft.transcript,
      flags: validateObservation(draft.values, activeStudy.fields),
      source: draft.source,
      language: draft.language,
      location: draft.location ?? null,
      recordedAt: draft.recordedAt,
      confirmedAt: now,
    };

    await saveRow(row);
    if (draft.pendingId) {
      await deletePendingObservation(draft.pendingId);
      setPendingItems((prev) => prev.filter((p) => p.id !== draft.pendingId));
    }

    setRows((prev) => [row, ...prev]);
    setDraft(null);
    setProcessError(null);
    showToast('Observation confirmed and saved to dataset.');
  };

  const handleDiscardDraft = async () => {
    if (draft?.pendingId) {
      await deletePendingObservation(draft.pendingId);
      setPendingItems((prev) => prev.filter((p) => p.id !== draft.pendingId));
    }
    setDraft(null);
    setProcessError(null);
  };

  const handleSaveEditedRow = async (updatedRow: ObservationRow) => {
    await saveRow(updatedRow);
    setRows((prev) => prev.map((r) => (r.id === updatedRow.id ? updatedRow : r)));
    showToast('Row updated.');
  };

  const handleDeleteRow = async (rowId: string) => {
    await deleteRow(rowId);
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    showToast('Row deleted.');
  };

  const handleExportCsv = () => {
    if (!activeStudy || rows.length === 0) return;
    const chronologicalRows = [...rows].sort((a, b) =>
      a.confirmedAt.localeCompare(b.confirmedAt)
    );
    const csv = serializeStudyRowsToCsv(activeStudy, chronologicalRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', makeCsvFilename(activeStudy.title));
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${rows.length} rows as CSV.`);
  };

  if (isHydrating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-sm text-ink-muted">
        Loading FieldNote...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink pb-20 md:pb-12">
      <Header
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          if (view !== 'record') {
            setProcessError(null);
          }
        }}
        onExportCsv={handleExportCsv}
        canExport={Boolean(activeStudy && rows.length > 0)}
        hasActiveStudy={Boolean(activeStudy)}
      />

      <main>
        {activeView === 'overview' && (
          <OverviewView
            studies={studies}
            activeStudy={activeStudy}
            rowCount={rows.length}
            flaggedCount={flaggedCount}
            pendingCount={pendingItems.length}
            isBuildingForm={isBuildingForm}
            buildError={buildError}
            onDraftStudy={handleDraftStudy}
            onLoadDemo={handleLoadDemo}
            onSelectStudy={(studyId) => {
              void loadStudyContext(studyId).then(() => setActiveView('record'));
            }}
            onDeleteStudy={(studyId) => void handleDeleteStudy(studyId)}
            onNavigate={setActiveView}
          />
        )}

        {activeView === 'form' && activeStudy && (
          <FormBuilderView
            study={activeStudy}
            isBuildingForm={isBuildingForm}
            buildError={buildError}
            onSaveStudy={handleSaveStudy}
            onRedraftFields={handleRedraftFields}
            onApproveAndRecord={handleApproveAndRecord}
          />
        )}

        {activeView === 'record' &&
          activeStudy &&
          (draft ? (
            <ReviewPanel
              study={activeStudy}
              draft={draft}
              onUpdateValues={handleUpdateDraft}
              onConfirm={handleConfirmDraft}
              onDiscard={() => void handleDiscardDraft()}
            />
          ) : (
            <RecordView
              study={activeStudy}
              pendingItems={pendingItems}
              isProcessing={isProcessing}
              isOnline={isOnline}
              processError={processError}
              onSubmitObservation={handleSubmitObservation}
              onRetryPending={(item) => processPendingItem(item)}
              onDeletePending={(id) => void handleDeletePending(id)}
            />
          ))}

        {activeView === 'dataset' && activeStudy && (
          <DatasetView
            study={activeStudy}
            rows={rows}
            onSaveRow={handleSaveEditedRow}
            onDeleteRow={handleDeleteRow}
            onGoRecord={() => setActiveView('record')}
          />
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
