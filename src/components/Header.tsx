import { Download, ClipboardList, Compass, Mic, Table2 } from 'lucide-react';
import type { AppView } from '../types';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onExportCsv: () => void;
  canExport: boolean;
  hasActiveStudy: boolean;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof Compass }> = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'form', label: 'Form', icon: ClipboardList },
  { id: 'record', label: 'Record', icon: Mic },
  { id: 'dataset', label: 'Dataset', icon: Table2 },
];

export function Header({
  activeView,
  onNavigate,
  onExportCsv,
  canExport,
  hasActiveStudy,
}: HeaderProps) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 md:h-16 md:px-6">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="font-display text-xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
          >
            FieldNote
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              const disabled = !hasActiveStudy && item.id !== 'overview';
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                    disabled
                      ? 'cursor-not-allowed text-ink-subtle/50'
                      : isActive
                        ? 'text-forest'
                        : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-forest"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!canExport}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-forest-hover disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-sm pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const disabled = !hasActiveStudy && item.id !== 'overview';
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-forest ${
                  disabled
                    ? 'cursor-not-allowed text-ink-subtle/45'
                    : isActive
                      ? 'text-forest'
                      : 'text-ink-muted'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" strokeWidth={isActive ? 2.25 : 1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
