import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CellValue, FieldDefinition, ObservationRow, Study } from '../types';
import { describeFieldConstraints } from '../utils/schema';
import {
  formatCellDisplay,
  parseCellInputForField,
  validateObservation,
} from '../utils/validation';

interface DatasetViewProps {
  study: Study;
  rows: ObservationRow[];
  onSaveRow: (row: ObservationRow) => Promise<void>;
  onDeleteRow: (rowId: string) => Promise<void>;
  onGoRecord: () => void;
}

export function DatasetView({
  study,
  rows,
  onSaveRow,
  onDeleteRow,
  onGoRecord,
}: DatasetViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'flagged'>('all');
  const [editingRow, setEditingRow] = useState<ObservationRow | null>(null);
  const [editValues, setEditValues] = useState<Record<string, CellValue>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const flaggedCount = useMemo(
    () => rows.filter((row) => row.flags.length > 0).length,
    [rows]
  );

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (filterMode === 'flagged' && row.flags.length === 0) return false;
      if (!query) return true;
      if (row.transcript.toLowerCase().includes(query)) return true;
      return study.fields.some((field) =>
        String(row.values[field.key] ?? '')
          .toLowerCase()
          .includes(query)
      );
    });
  }, [rows, filterMode, searchQuery, study.fields]);

  const editFlags = useMemo(
    () => validateObservation(editValues, study.fields),
    [editValues, study.fields]
  );

  const openEditor = (row: ObservationRow) => {
    setEditingRow(row);
    setEditValues({ ...row.values });
  };

  const handleEditCell = (field: FieldDefinition, raw: string | boolean | null) => {
    setEditValues((prev) => ({
      ...prev,
      [field.key]: parseCellInputForField(raw, field),
    }));
  };

  const handleSaveEdit = async () => {
    if (!editingRow) return;
    const updated: ObservationRow = {
      ...editingRow,
      values: editValues,
      flags: editFlags,
      updatedAt: new Date().toISOString(),
    };
    await onSaveRow(updated);
    setEditingRow(null);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-6 md:py-10">
      <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-subtle tabular-nums">
            {study.title}
            <span aria-hidden="true"> · </span>
            {rows.length} {rows.length === 1 ? 'row' : 'rows'}
            <span aria-hidden="true"> · </span>
            {flaggedCount} flagged
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-3xl">
            Confirmed dataset
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoRecord}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <Mic className="h-4 w-4 text-forest" aria-hidden="true" />
            <span>New observation</span>
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <h2 className="text-lg font-semibold text-ink">No confirmed rows yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            Record or type your first field observation, review the checked values, and confirm it
            to build your spreadsheet.
          </p>
          <button
            type="button"
            onClick={onGoRecord}
            className="mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Record first observation</span>
          </button>
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search dataset rows"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search sites, values, or notes..."
                className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 py-2 text-sm text-ink focus:border-forest focus:outline-2 focus:outline-forest/25"
              />
            </div>

            <div
              role="group"
              aria-label="Filter rows"
              className="inline-flex rounded-lg bg-surface-muted p-0.5 self-start sm:self-auto"
            >
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`min-h-[38px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'all'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                All ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('flagged')}
                className={`min-h-[38px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'flagged'
                    ? 'bg-surface text-warn shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Flagged ({flaggedCount})
              </button>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="mt-6 rounded-xl border border-line bg-surface px-6 py-10 text-center text-sm text-ink-muted">
              No rows match the current filter.
            </div>
          ) : (
            <>
              <div className="mt-5 hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="border-b border-line bg-surface-muted/70 text-xs font-semibold text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">#</th>
                      {study.fields.map((field) => {
                        const showUnit =
                          field.unit &&
                          field.unit.toLowerCase() !== field.name.trim().toLowerCase();
                        return (
                          <th
                            key={field.id}
                            className={`px-2.5 py-2.5 align-bottom font-semibold leading-tight ${
                              field.type === 'number' ? 'text-right' : ''
                            }`}
                          >
                            <span className="block">{field.name}</span>
                            {showUnit ? (
                              <span className="mt-0.5 block text-[11px] font-normal text-ink-subtle">
                                {field.unit}
                              </span>
                            ) : null}
                          </th>
                        );
                      })}
                      <th className="px-2.5 py-2.5 align-bottom font-semibold whitespace-nowrap">
                        Checks
                      </th>
                      <th className="px-3 py-2.5 align-bottom text-right font-semibold whitespace-nowrap">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredRows.map((row, idx) => {
                      const flaggedKeys = new Set(row.flags.map((f) => f.fieldKey));
                      const isConfirming = confirmDeleteId === row.id;
                      return (
                        <tr key={row.id} className="hover:bg-canvas/70">
                          <td className="px-3 py-2.5 font-mono text-xs text-ink-subtle tabular-nums">
                            {filteredRows.length - idx}
                          </td>
                          {study.fields.map((field) => {
                            const isFlagged = flaggedKeys.has(field.key);
                            return (
                              <td
                                key={field.id}
                                className={`px-2.5 py-2.5 ${
                                  field.type === 'number'
                                    ? 'text-right font-mono tabular-nums whitespace-nowrap'
                                    : field.type === 'text'
                                      ? 'max-w-[200px] truncate'
                                      : 'whitespace-nowrap'
                                } ${
                                  isFlagged
                                    ? 'bg-warn-bg/70 font-semibold text-warn'
                                    : 'text-ink'
                                }`}
                                title={
                                  field.type === 'text'
                                    ? formatCellDisplay(row.values[field.key], field)
                                    : undefined
                                }
                              >
                                {formatCellDisplay(row.values[field.key], field)}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2.5 whitespace-nowrap text-xs">
                            {row.flags.length === 0 ? (
                              <span className="text-forest">Clean</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-warn">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                {row.flags.length} {row.flags.length === 1 ? 'flag' : 'flags'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onDeleteRow(row.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-md bg-danger px-2.5 py-1.5 text-xs font-semibold text-white"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-muted"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditor(row)}
                                  aria-label={`Edit row ${filteredRows.length - idx}`}
                                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
                                >
                                  <Pencil className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(row.id)}
                                  aria-label={`Delete row ${filteredRows.length - idx}`}
                                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md text-ink-muted hover:bg-danger-bg hover:text-danger"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 space-y-3 md:hidden">
                {filteredRows.map((row) => {
                  const firstField = study.fields[0];
                  const headingValue = firstField
                    ? formatCellDisplay(row.values[firstField.key], firstField)
                    : 'Observation';
                  const isConfirming = confirmDeleteId === row.id;
                  return (
                    <article
                      key={row.id}
                      className="rounded-xl border border-line bg-surface p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-ink">{headingValue}</h2>
                          <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                            {new Date(row.confirmedAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            <span aria-hidden="true"> · </span>
                            {row.flags.length === 0 ? (
                              <span className="text-forest">Clean</span>
                            ) : (
                              <span className="font-semibold text-warn">
                                {row.flags.length} {row.flags.length === 1 ? 'flag' : 'flags'}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditor(row)}
                            aria-label={`Edit observation ${headingValue}`}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-line text-ink-muted"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {isConfirming ? (
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteRow(row.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[40px] rounded-lg bg-danger px-3 text-xs font-semibold text-white"
                            >
                              Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(row.id)}
                              aria-label={`Delete observation ${headingValue}`}
                              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-line text-ink-muted"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
                        {study.fields.slice(1).map((field) => (
                          <div key={field.id}>
                            <dt className="text-ink-subtle">{field.name}</dt>
                            <dd
                              className={`mt-0.5 font-medium text-ink ${
                                field.type === 'number' ? 'font-mono tabular-nums' : ''
                              }`}
                            >
                              {formatCellDisplay(row.values[field.key], field)}
                              {field.unit && row.values[field.key] != null ? ` ${field.unit}` : ''}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {editingRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-row-heading"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 id="edit-row-heading" className="text-xl font-bold text-ink">
                  Edit saved row
                </h2>
                <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                  Confirmed {new Date(editingRow.confirmedAt).toLocaleString()}
                  {editingRow.location
                    ? ` · ${editingRow.location.latitude.toFixed(4)}, ${editingRow.location.longitude.toFixed(4)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                aria-label="Close edit dialog"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {editingRow.transcript && (
              <div className="mt-4 rounded-lg bg-canvas p-3 text-xs leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">Transcript: </span>
                {editingRow.transcript}
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {study.fields.map((field) => {
                const value = editValues[field.key];
                const flag = editFlags.find((f) => f.fieldKey === field.key);
                const inputId = `modal-field-${field.key}`;
                return (
                  <div key={field.id}>
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={inputId} className="text-xs font-semibold text-ink">
                        {field.name}
                      </label>
                      <span className="text-[11px] text-ink-subtle truncate">
                        {describeFieldConstraints(field)}
                      </span>
                    </div>
                    {field.type === 'boolean' ? (
                      <select
                        id={inputId}
                        value={value === true ? 'yes' : value === false ? 'no' : ''}
                        onChange={(e) =>
                          handleEditCell(
                            field,
                            e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null
                          )
                        }
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink focus:border-forest focus:bg-surface"
                      >
                        <option value="">— Blank —</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    ) : field.type === 'select' && field.choices && field.choices.length > 0 ? (
                      <select
                        id={inputId}
                        value={value === null || value === undefined ? '' : String(value)}
                        onChange={(e) => handleEditCell(field, e.target.value || null)}
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink focus:border-forest focus:bg-surface"
                      >
                        <option value="">— Blank —</option>
                        {field.choices.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={inputId}
                        type="text"
                        inputMode={field.type === 'number' ? 'decimal' : 'text'}
                        value={value === null || value === undefined ? '' : String(value)}
                        onChange={(e) => handleEditCell(field, e.target.value)}
                        className={`mt-1 min-h-[42px] w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink focus:border-forest focus:bg-surface ${
                          field.type === 'number' ? 'font-mono tabular-nums' : ''
                        }`}
                      />
                    )}
                    {flag && (
                      <p
                        className={`mt-1 text-xs ${
                          flag.severity === 'error' ? 'text-danger' : 'text-warn'
                        }`}
                      >
                        {flag.message}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="min-h-[42px] rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                className="min-h-[42px] rounded-lg bg-forest px-5 text-sm font-semibold text-white hover:bg-forest-hover"
              >
                Save row
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
