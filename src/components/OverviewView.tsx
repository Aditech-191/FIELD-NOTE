import { useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Mic,
  Table2,
  ClipboardList,
  Trash2,
} from 'lucide-react';
import type { AppView, Study } from '../types';
import { EXAMPLE_STUDY_DESCRIPTIONS } from '../data/demoStudy';

interface OverviewViewProps {
  studies: Study[];
  activeStudy: Study | null;
  rowCount: number;
  flaggedCount: number;
  pendingCount: number;
  isBuildingForm: boolean;
  buildError: string | null;
  onDraftStudy: (description: string) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onSelectStudy: (studyId: string) => void;
  onDeleteStudy: (studyId: string) => void;
  onNavigate: (view: AppView) => void;
}

export function OverviewView({
  studies,
  activeStudy,
  rowCount,
  flaggedCount,
  pendingCount,
  isBuildingForm,
  buildError,
  onDraftStudy,
  onLoadDemo,
  onSelectStudy,
  onDeleteStudy,
  onNavigate,
}: OverviewViewProps) {
  const [description, setDescription] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = description.trim();
    if (trimmed.length < 8) {
      setValidationError('Describe what you are measuring in a sentence or two.');
      return;
    }
    setValidationError(null);
    await onDraftStudy(trimmed);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
        <section className="flex flex-col justify-between lg:col-span-7">
          <div>
            <p className="text-sm font-medium text-forest">Voice-to-dataset field notebook</p>
            <h1 className="mt-3 text-[clamp(2rem,4vw,3.15rem)] font-bold leading-[1.08] tracking-tight text-ink">
              Describe your study, then just talk.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-muted md:text-[17px]">
              FieldNote turns spoken field observations into a clean, checked dataset so students and
              researchers stop retyping paper notes at night.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label
                  htmlFor="study-description-input"
                  className="block text-sm font-semibold text-ink"
                >
                  Start a new study
                </label>
                <p className="mt-0.5 text-sm text-ink-subtle">
                  List what you measure, any units, and allowed ranges or choices.
                </p>
                <textarea
                  id="study-description-input"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  rows={4}
                  maxLength={1200}
                  placeholder="Example: Daily borehole checks — site ID, pH (6.5–8.5), flow rate (L/min), colour (clear, cloudy, muddy), and pump working yes/no."
                  className="mt-2.5 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-base leading-relaxed text-ink placeholder:text-ink-subtle/75 focus:border-forest focus:outline-2 focus:outline-offset-0 focus:outline-forest/30"
                />
              </div>

              {(validationError || buildError) && (
                <div
                  role="alert"
                  className="rounded-lg border border-danger-line bg-danger-bg px-4 py-3 text-sm text-danger"
                >
                  {validationError || buildError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isBuildingForm}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-forest-hover disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  {isBuildingForm ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Drafting form...</span>
                    </>
                  ) : (
                    <>
                      <span>Draft form</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void onLoadDemo()}
                  disabled={isBuildingForm}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-5 py-2.5 text-sm font-semibold text-ink whitespace-nowrap transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  <span>Load water point demo</span>
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-subtle">
              <span>Try an example:</span>
              {EXAMPLE_STUDY_DESCRIPTIONS.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  onClick={() => {
                    setDescription(example.prompt);
                    setValidationError(null);
                  }}
                  className="font-medium text-forest underline decoration-forest/35 underline-offset-4 transition-colors hover:text-forest-hover hover:decoration-forest"
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="flex flex-col rounded-2xl border border-line bg-surface p-6 lg:col-span-5">
          {activeStudy ? (
            <div className="flex h-full flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-ink-subtle">
                  {activeStudy.isDemo ? 'Demo study loaded' : 'Active study'}
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">{activeStudy.fields.length} fields</span>
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">
                  {activeStudy.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {activeStudy.description}
                </p>

                <dl className="mt-6 grid grid-cols-3 gap-4 border-y border-line py-5">
                  <div>
                    <dt className="text-xs text-ink-subtle">Confirmed rows</dt>
                    <dd className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                      {rowCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-subtle">Flagged</dt>
                    <dd
                      className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                        flaggedCount > 0 ? 'text-warn' : 'text-ink'
                      }`}
                    >
                      {flaggedCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-subtle">Pending</dt>
                    <dd className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                      {pendingCount}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('record')}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-forest-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Record observation</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('form')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <ClipboardList className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Edit form</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('dataset')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <Table2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>View dataset</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-ink">How a field check works</h2>
                <ol className="mt-5 divide-y divide-line">
                  <li className="py-3.5 first:pt-0">
                    <p className="text-sm font-semibold text-ink">1. Describe once, edit freely</p>
                    <p className="mt-1 text-sm text-ink-muted">
                      Gemini drafts columns, units, and allowed ranges. Rename, delete, or tune any
                      rule before heading out.
                    </p>
                  </li>
                  <li className="py-3.5">
                    <p className="text-sm font-semibold text-ink">2. Speak a 60-second note</p>
                    <p className="mt-1 text-sm text-ink-muted">
                      Record in English or Swahili—or type in noisy spots. Audio stays on your
                      device until the row is confirmed.
                    </p>
                  </li>
                  <li className="py-3.5 last:pb-0">
                    <p className="text-sm font-semibold text-ink">3. Review flags and export CSV</p>
                    <p className="mt-1 text-sm text-ink-muted">
                      Missing, out-of-range, and unlisted values are flagged in code. Fix cells by
                      tap or voice, then export a spreadsheet file.
                    </p>
                  </li>
                </ol>
              </div>
              <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-ink-subtle">
                Data stays in this browser (IndexedDB) with no account required. Avoid recording
                personal names or sensitive details.
              </p>
            </div>
          )}
        </aside>
      </div>

      {studies.length > 0 && (
        <section className="mt-10 border-t border-line pt-8">
          <h2 className="text-lg font-semibold text-ink">Saved studies on this device</h2>
          <div className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
            {studies.map((study) => {
              const isCurrent = activeStudy?.id === study.id;
              const isConfirmingDelete = confirmDeleteId === study.id;
              return (
                <div
                  key={study.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <button
                    type="button"
                    onClick={() => onSelectStudy(study.id)}
                    className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <p className="text-sm font-semibold text-ink">
                      {study.title}
                      {isCurrent && (
                        <span className="font-normal text-forest"> · Active</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                      {study.fields.length} fields
                      <span aria-hidden="true"> · </span>
                      {study.isDemo ? 'Demo dataset' : 'Custom study'}
                      <span aria-hidden="true"> · </span>
                      Updated {new Date(study.updatedAt).toLocaleDateString()}
                    </p>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onSelectStudy(study.id)}
                        className="min-h-[40px] rounded-lg border border-line bg-canvas px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                      >
                        Open
                      </button>
                    )}

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteStudy(study.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[40px] rounded-lg bg-danger px-3 text-xs font-semibold text-white hover:bg-danger/90"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] rounded-lg border border-line px-3 text-xs font-medium text-ink-muted hover:text-ink"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete study ${study.title}`}
                        onClick={() => setConfirmDeleteId(study.id)}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-danger-bg hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
