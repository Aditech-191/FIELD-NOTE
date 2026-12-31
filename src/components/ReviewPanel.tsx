import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  Square,
  X,
} from 'lucide-react';
import type {
  CellFlag,
  CellValue,
  DraftObservation,
  FieldDefinition,
  Study,
} from '../types';
import {
  base64ToDataUrl,
  blobToBase64,
  normalizeBaseMimeType,
  pickSupportedAudioMimeType,
} from '../services/audio';
import { voiceCorrectObservation } from '../services/api';
import { describeFieldConstraints } from '../utils/schema';
import { parseCellInputForField, validateObservation } from '../utils/validation';

interface ReviewPanelProps {
  study: Study;
  draft: DraftObservation;
  onUpdateValues: (values: Record<string, CellValue>, flags: CellFlag[]) => void;
  onConfirm: () => Promise<void>;
  onDiscard: () => void;
}

export function ReviewPanel({
  study,
  draft,
  onUpdateValues,
  onConfirm,
  onDiscard,
}: ReviewPanelProps) {
  const [commandText, setCommandText] = useState('');
  const [isApplyingCorrection, setIsApplyingCorrection] = useState(false);
  const [correctionFeedback, setCorrectionFeedback] = useState<string | null>(null);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [isRecordingCmd, setIsRecordingCmd] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const flagMap = useMemo(() => {
    const map = new Map<string, CellFlag>();
    for (const flag of draft.flags) {
      map.set(flag.fieldKey, flag);
    }
    return map;
  }, [draft.flags]);

  const handleFieldChange = (field: FieldDefinition, raw: string | boolean | null) => {
    const parsed = parseCellInputForField(raw, field);
    const nextValues = { ...draft.values, [field.key]: parsed };
    const nextFlags = validateObservation(nextValues, study.fields);
    onUpdateValues(nextValues, nextFlags);
  };

  const applyCorrectionUpdates = (
    updates: Array<{ fieldKey: string; value: string | null }>,
    heardText: string
  ) => {
    const nextValues = { ...draft.values };
    const changedLabels: string[] = [];

    for (const update of updates) {
      const field = study.fields.find((f) => f.key === update.fieldKey);
      if (!field) continue;
      nextValues[field.key] = parseCellInputForField(update.value, field);
      changedLabels.push(`${field.name} → ${update.value ?? 'blank'}`);
    }

    const nextFlags = validateObservation(nextValues, study.fields);
    onUpdateValues(nextValues, nextFlags);
    setCorrectionFeedback(
      changedLabels.length > 0
        ? `Updated: ${changedLabels.join(', ')}${heardText ? ` ("${heardText}")` : ''}`
        : null
    );
  };

  const handleTypedCorrection = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = commandText.trim();
    if (trimmed.length < 2) return;

    setIsApplyingCorrection(true);
    setCorrectionError(null);
    setCorrectionFeedback(null);
    try {
      const res = await voiceCorrectObservation({
        mode: 'text',
        language: draft.language,
        fields: study.fields,
        currentValues: draft.values,
        commandText: trimmed,
      });
      applyCorrectionUpdates(res.updates, res.heardText);
      setCommandText('');
    } catch (err) {
      setCorrectionError(err instanceof Error ? err.message : 'Could not apply correction.');
    } finally {
      setIsApplyingCorrection(false);
    }
  };

  const stopCorrectionRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecordingCmd(false);
  };

  const startCorrectionRecording = async () => {
    setCorrectionError(null);
    setCorrectionFeedback(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCorrectionError('Microphone not available here. Type a correction instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMimeType();
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const cleanMime = normalizeBaseMimeType(recorder.mimeType || mimeType);
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        for (const t of stream.getTracks()) t.stop();
        streamRef.current = null;
        if (blob.size === 0) return;

        setIsApplyingCorrection(true);
        try {
          const base64 = await blobToBase64(blob);
          const res = await voiceCorrectObservation({
            mode: 'audio',
            language: draft.language,
            fields: study.fields,
            currentValues: draft.values,
            audioBase64: base64,
            mimeType: cleanMime,
          });
          applyCorrectionUpdates(res.updates, res.heardText);
        } catch (err) {
          setCorrectionError(err instanceof Error ? err.message : 'Could not apply voice fix.');
        } finally {
          setIsApplyingCorrection(false);
        }
      };

      recorder.start(200);
      setIsRecordingCmd(true);
      window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          stopCorrectionRecording();
        }
      }, 12000);
    } catch {
      setCorrectionError('Microphone permission blocked. Type a correction instead.');
    }
  };

  const flagCount = draft.flags.length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-6 md:py-10">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold">
            {flagCount === 0 ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-forest" aria-hidden="true" />
                <span className="text-forest">All checks passed</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-warn" aria-hidden="true" />
                <span className="text-warn tabular-nums">
                  {flagCount} {flagCount === 1 ? 'flag' : 'flags'} to review
                </span>
              </>
            )}
            {draft.processingMs !== undefined && (
              <span className="font-mono text-xs font-normal text-ink-subtle tabular-nums">
                · {(draft.processingMs / 1000).toFixed(1)}s
              </span>
            )}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-3xl">
            Review &amp; confirm row
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Discard</span>
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-forest px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-forest-hover"
          >
            <span>Confirm &amp; save row</span>
          </button>
        </div>
      </div>

      <section className="mt-6 rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-semibold text-ink-subtle">What was heard</p>
        <p className="mt-1.5 text-base leading-relaxed text-ink">
          {draft.transcript || 'No transcript returned.'}
        </p>
        {draft.audioBase64 && draft.mimeType && (
          <audio
            controls
            preload="metadata"
            src={base64ToDataUrl(draft.audioBase64, draft.mimeType)}
            className="mt-4 w-full max-w-md"
          />
        )}
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface-muted/60 p-4">
        <form
          onSubmit={handleTypedCorrection}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <label htmlFor="voice-correct-input" className="text-xs font-semibold text-ink shrink-0">
            Quick fix
          </label>
          <input
            id="voice-correct-input"
            type="text"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder='e.g. "change pH to 7.1" or "set colour to clear"'
            className="min-h-[42px] flex-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-forest focus:outline-2 focus:outline-forest/25"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isApplyingCorrection || commandText.trim().length < 2}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50"
            >
              {isApplyingCorrection ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                'Apply'
              )}
            </button>
            <button
              type="button"
              disabled={isApplyingCorrection}
              onClick={isRecordingCmd ? stopCorrectionRecording : () => void startCorrectionRecording()}
              aria-label={isRecordingCmd ? 'Stop voice correction' : 'Fix by voice'}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold text-white whitespace-nowrap transition-colors disabled:opacity-50 ${
                isRecordingCmd ? 'bg-danger hover:bg-danger/90' : 'bg-forest hover:bg-forest-hover'
              }`}
            >
              {isRecordingCmd ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Fix by voice</span>
                </>
              )}
            </button>
          </div>
        </form>
        {correctionFeedback && (
          <p className="mt-2 text-xs font-medium text-forest">{correctionFeedback}</p>
        )}
        {correctionError && (
          <p className="mt-2 text-xs font-medium text-danger">{correctionError}</p>
        )}
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2" aria-label="Extracted observation values">
        {study.fields.map((field) => {
          const flag = flagMap.get(field.key);
          const value = draft.values[field.key];
          const inputId = `review-field-${field.key}`;
          const isError = flag?.severity === 'error';
          const isWarn = flag?.severity === 'warning';

          return (
            <div
              key={field.id}
              className={`rounded-xl border p-4 ${
                isError
                  ? 'border-danger-line bg-danger-bg/60'
                  : isWarn
                    ? 'border-warn-line bg-warn-bg/60'
                    : 'border-line bg-surface'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={inputId} className="text-sm font-semibold text-ink">
                  {field.name}
                </label>
                <span className="text-xs text-ink-subtle truncate">
                  {describeFieldConstraints(field)}
                </span>
              </div>

              <div className="mt-2">
                {field.type === 'boolean' ? (
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Yes', val: true },
                      { label: 'No', val: false },
                      { label: 'Blank', val: null },
                    ].map((option) => {
                      const active = value === option.val;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          onClick={() => handleFieldChange(field, option.val)}
                          className={`min-h-[44px] rounded-lg border text-sm font-semibold transition-colors ${
                            active
                              ? 'border-forest bg-forest text-white'
                              : 'border-line-strong bg-surface text-ink-muted hover:text-ink'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                ) : field.type === 'select' && field.choices && field.choices.length > 0 ? (
                  <select
                    id={inputId}
                    value={value === null || value === undefined ? '' : String(value)}
                    onChange={(e) => handleFieldChange(field, e.target.value || null)}
                    className="min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-forest focus:outline-2 focus:outline-forest/25"
                  >
                    <option value="">— Blank —</option>
                    {field.choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                    {value !== null &&
                      value !== undefined &&
                      !field.choices.some(
                        (c) => c.toLowerCase() === String(value).toLowerCase()
                      ) && (
                        <option value={String(value)}>
                          {String(value)} (unlisted)
                        </option>
                      )}
                  </select>
                ) : (
                  <input
                    id={inputId}
                    type="text"
                    inputMode={field.type === 'number' ? 'decimal' : 'text'}
                    value={value === null || value === undefined ? '' : String(value)}
                    onChange={(e) => handleFieldChange(field, e.target.value)}
                    placeholder={field.type === 'number' ? `Blank${field.unit ? ` (${field.unit})` : ''}` : 'Blank'}
                    className={`min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-forest focus:outline-2 focus:outline-forest/25 ${
                      field.type === 'number' ? 'font-mono tabular-nums' : ''
                    }`}
                  />
                )}
              </div>

              {flag && (
                <p
                  className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${
                    isError ? 'text-danger' : 'text-warn'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{flag.message}</span>
                </p>
              )}
            </div>
          );
        })}
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <p className="text-xs text-ink-subtle">
          Values are checked deterministically by app rules—not guessed by AI.
        </p>
        <button
          type="button"
          onClick={() => void onConfirm()}
          className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-forest px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-forest-hover"
        >
          Confirm &amp; save row
        </button>
      </div>
    </div>
  );
}
