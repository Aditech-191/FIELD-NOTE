import { useState, useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { FieldDefinition, FieldType, Study } from '../types';
import { createFieldId, ensureUniqueKey, normalizeChoices, parseNullableNumber } from '../utils/schema';

interface FormBuilderViewProps {
  study: Study;
  isBuildingForm: boolean;
  buildError: string | null;
  onSaveStudy: (study: Study) => Promise<void>;
  onRedraftFields: (description: string) => Promise<void>;
  onApproveAndRecord: (study: Study) => Promise<void>;
}

const FIELD_TYPES: Array<{ value: FieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Choice list' },
  { value: 'boolean', label: 'Yes / No' },
];

export function FormBuilderView({
  study,
  isBuildingForm,
  buildError,
  onSaveStudy,
  onRedraftFields,
  onApproveAndRecord,
}: FormBuilderViewProps) {
  const [title, setTitle] = useState(study.title);
  const [description, setDescription] = useState(study.description);
  const [fields, setFields] = useState<FieldDefinition[]>(study.fields);
  const [choiceDrafts, setChoiceDrafts] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(study.title);
    setDescription(study.description);
    setFields(study.fields);
    const initialChoices: Record<string, string> = {};
    for (const field of study.fields) {
      if (field.type === 'select') {
        initialChoices[field.id] = (field.choices ?? []).join(', ');
      }
    }
    setChoiceDrafts(initialChoices);
  }, [study]);

  const updateField = (id: string, patch: Partial<FieldDefinition>) => {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
    setSavedNotice(false);
  };

  const handleAddField = () => {
    const usedKeys = new Set(fields.map((f) => f.key));
    const newId = createFieldId('fld');
    const newField: FieldDefinition = {
      id: newId,
      key: ensureUniqueKey('new_field', usedKeys),
      name: '',
      type: 'text',
      required: false,
    };
    setFields((prev) => [...prev, newField]);
    setSavedNotice(false);
  };

  const handleDeleteField = (id: string) => {
    setFields((prev) => prev.filter((f) => f.id !== id));
    setSavedNotice(false);
  };

  const handleMoveField = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIndex];
      copy[nextIndex] = temp;
      return copy;
    });
    setSavedNotice(false);
  };

  const buildCleanedStudy = (): Study | null => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Give your study a short title.');
      return null;
    }

    const validFields = fields
      .map((field) => {
        const name = field.name.trim();
        if (!name) return null;
        let min = field.type === 'number' ? parseNullableNumber(field.min) : null;
        let max = field.type === 'number' ? parseNullableNumber(field.max) : null;
        if (min !== null && max !== null && min > max) {
          const swap = min;
          min = max;
          max = swap;
        }
        const choices =
          field.type === 'select'
            ? normalizeChoices(choiceDrafts[field.id] ?? field.choices ?? [])
            : [];
        return {
          ...field,
          name,
          unit: field.unit?.trim() || undefined,
          min: field.type === 'number' ? min : undefined,
          max: field.type === 'number' ? max : undefined,
          choices: field.type === 'select' ? choices : undefined,
          description: field.description?.trim() || undefined,
        } as FieldDefinition;
      })
      .filter((f): f is FieldDefinition => f !== null);

    if (validFields.length === 0) {
      setFormError('Add at least one named field before saving.');
      return null;
    }

    // Preserve existing keys for already-saved fields so recorded rows stay aligned.
    const usedKeys = new Set<string>();
    const finalizedFields = validFields.map((field) => {
      const baseCandidate =
        study.fields.some((orig) => orig.id === field.id) && field.key
          ? field.key
          : field.name;
      const key = ensureUniqueKey(baseCandidate, usedKeys);
      usedKeys.add(key);
      return { ...field, key };
    });

    setFormError(null);
    const now = new Date().toISOString();
    return {
      ...study,
      title: trimmedTitle,
      description: description.trim(),
      fields: finalizedFields,
      approvedAt: now,
      updatedAt: now,
    };
  };

  const handleSave = async () => {
    const cleaned = buildCleanedStudy();
    if (!cleaned) return;
    await onSaveStudy(cleaned);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  const handleApproveAndStart = async () => {
    const cleaned = buildCleanedStudy();
    if (!cleaned) return;
    await onApproveAndRecord(cleaned);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-6 md:py-10">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-subtle tabular-nums">
            Form builder · {fields.length} {fields.length === 1 ? 'field' : 'fields'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-3xl">
            Edit study form
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Tune column names, units, allowed ranges, and required checks before recording.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSave()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
          >
            {savedNotice ? (
              <>
                <Check className="h-4 w-4 text-forest" aria-hidden="true" />
                <span>Saved</span>
              </>
            ) : (
              <span>Save changes</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleApproveAndStart()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-forest-hover"
          >
            <span>Approve &amp; record</span>
          </button>
        </div>
      </div>

      <section className="mt-6 grid gap-4 rounded-xl border border-line bg-surface p-5 md:grid-cols-12">
        <div className="md:col-span-5">
          <label htmlFor="study-title" className="block text-sm font-semibold text-ink">
            Study title
          </label>
          <input
            id="study-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSavedNotice(false);
            }}
            placeholder="e.g. Community Water Point Survey"
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-line-strong bg-canvas px-3.5 py-2 text-sm text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
          />
        </div>

        <div className="md:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="study-desc" className="block text-sm font-semibold text-ink">
              Study description
            </label>
            <button
              type="button"
              disabled={isBuildingForm || description.trim().length < 8}
              onClick={() => void onRedraftFields(description.trim())}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:text-forest-hover disabled:cursor-not-allowed disabled:text-ink-subtle"
            >
              {isBuildingForm ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Redraft with Gemini</span>
            </button>
          </div>
          <textarea
            id="study-desc"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setSavedNotice(false);
            }}
            rows={3}
            className="mt-1.5 w-full rounded-lg border border-line-strong bg-canvas px-3.5 py-2 text-sm leading-relaxed text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
          />
        </div>
      </section>

      {(formError || buildError) && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-danger-line bg-danger-bg px-4 py-3 text-sm text-danger"
        >
          {formError || buildError}
        </div>
      )}

      <section className="mt-6 space-y-3" aria-label="Study fields">
        {fields.map((field, index) => (
          <div
            key={field.id}
            className="rounded-xl border border-line bg-surface p-4 transition-colors"
          >
            <div className="grid gap-3 md:grid-cols-12 md:items-end">
              <div className="md:col-span-4">
                <label
                  htmlFor={`field-name-${field.id}`}
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Field name
                </label>
                <input
                  id={`field-name-${field.id}`}
                  type="text"
                  value={field.name}
                  onChange={(e) => updateField(field.id, { name: e.target.value })}
                  placeholder="e.g. pH or Flow rate"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm font-medium text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 md:col-span-4">
                <div>
                  <label
                    htmlFor={`field-type-${field.id}`}
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Type
                  </label>
                  <select
                    id={`field-type-${field.id}`}
                    value={field.type}
                    onChange={(e) => {
                      const nextType = e.target.value as FieldType;
                      updateField(field.id, {
                        type: nextType,
                        min: nextType === 'number' ? field.min ?? null : null,
                        max: nextType === 'number' ? field.max ?? null : null,
                        choices: nextType === 'select' ? field.choices ?? [] : [],
                      });
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                  >
                    {FIELD_TYPES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`field-unit-${field.id}`}
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Unit (optional)
                  </label>
                  <input
                    id={`field-unit-${field.id}`}
                    type="text"
                    value={field.unit ?? ''}
                    disabled={field.type === 'boolean' || field.type === 'select'}
                    onChange={(e) => updateField(field.id, { unit: e.target.value })}
                    placeholder={field.type === 'number' ? 'L/min, °C' : '—'}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm font-mono text-ink disabled:opacity-50 focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 md:col-span-4 md:justify-end">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) => updateField(field.id, { required: e.target.checked })}
                    className="h-4 w-4 accent-forest"
                  />
                  <span>Required</span>
                </label>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMoveField(index, -1)}
                    aria-label={`Move ${field.name || 'field'} up`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-35"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === fields.length - 1}
                    onClick={() => handleMoveField(index, 1)}
                    aria-label={`Move ${field.name || 'field'} down`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-35"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteField(field.id)}
                    aria-label={`Delete field ${field.name || index + 1}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-danger-bg hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {field.type === 'number' && (
              <div className="mt-3 border-t border-line pt-3">
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                <div>
                  <label
                    htmlFor={`field-min-${field.id}`}
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Minimum allowed
                  </label>
                  <input
                    id={`field-min-${field.id}`}
                    type="number"
                    step="any"
                    value={field.min ?? ''}
                    onChange={(e) =>
                      updateField(field.id, {
                        min: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="No min"
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 font-mono text-sm tabular-nums text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`field-max-${field.id}`}
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Maximum allowed
                  </label>
                  <input
                    id={`field-max-${field.id}`}
                    type="number"
                    step="any"
                    value={field.max ?? ''}
                    onChange={(e) =>
                      updateField(field.id, {
                        max: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="No max"
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 font-mono text-sm tabular-nums text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                  />
                </div>
                </div>
              </div>
            )}

            {field.type === 'select' && (
              <div className="mt-3 border-t border-line pt-3">
                <label
                  htmlFor={`field-choices-${field.id}`}
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Allowed values (comma-separated)
                </label>
                <input
                  id={`field-choices-${field.id}`}
                  type="text"
                  value={choiceDrafts[field.id] ?? (field.choices ?? []).join(', ')}
                  onChange={(e) => {
                    const value = e.target.value;
                    setChoiceDrafts((prev) => ({ ...prev, [field.id]: value }));
                    updateField(field.id, { choices: normalizeChoices(value) });
                  }}
                  placeholder="clear, slightly cloudy, muddy, rusty"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                />
              </div>
            )}
          </div>
        ))}
      </section>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleAddField}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-forest hover:text-forest"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add field</span>
        </button>

        <button
          type="button"
          onClick={() => void handleApproveAndStart()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-forest px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-forest-hover"
        >
          <span>Approve &amp; start recording</span>
        </button>
      </div>
    </div>
  );
}
