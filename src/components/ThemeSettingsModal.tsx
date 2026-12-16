import { Check, Monitor, Palette, Sparkles, X } from 'lucide-react';
import { THEME_PRESETS } from '../data/jobs';
import type { ThemeId, ThemePreferences } from '../types';

interface ThemeSettingsModalProps {
  open: boolean;
  preferences: ThemePreferences;
  onClose: () => void;
  onChangePreferences: (next: ThemePreferences) => void;
}

export function ThemeSettingsModal({
  open,
  preferences,
  onClose,
  onChangePreferences,
}: ThemeSettingsModalProps) {
  if (!open) return null;

  const setTheme = (theme: ThemeId) => {
    onChangePreferences({ ...preferences, theme });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Visual Theme & Motion Settings"
    >
      <div className="w-full max-w-xl rounded-xl border sjh-card p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider sjh-accent-text">
              <Palette className="h-3.5 w-3.5" />
              <span>Visual Command Theme</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-50">
              Cinematic Interface &amp; Accessibility
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Switch aesthetic presets without sacrificing tabular legibility or
              contrast.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close theme settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {THEME_PRESETS.map((preset) => {
            const active = preferences.theme === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setTheme(preset.id)}
                className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-colors ${
                  active
                    ? 'border-[var(--sjh-border-strong)] bg-[var(--sjh-surface-selected)]'
                    : 'border-slate-800/80 sjh-card-deep hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-100">
                      {preset.name}
                    </span>
                    {active && (
                      <Check className="h-4 w-4 shrink-0 sjh-accent-text" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {preset.subtitle}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2 border-t border-slate-800/70 pt-2.5">
                  {preset.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-3.5 w-6 rounded border border-white/10"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                  {preset.id === 'anime-cyberpunk' && (
                    <span className="ml-auto font-mono text-[10px] text-slate-400">
                      Default
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800/80 sjh-card-deep p-4">
          <div className="flex items-start gap-2.5">
            <Monitor className="mt-0.5 h-4 w-4 shrink-0 sjh-accent-text" />
            <div>
              <p className="text-xs font-semibold text-slate-100">
                Reduced Motion Mode
              </p>
              <p className="text-[11px] text-slate-400">
                Minimizes transitions and animated visual effects (also honors
                OS prefers-reduced-motion).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onChangePreferences({
                ...preferences,
                reducedMotion: !preferences.reducedMotion,
              })
            }
            className={`shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              preferences.reducedMotion
                ? 'border-[var(--sjh-border-strong)] bg-[var(--sjh-surface-selected)] sjh-accent-text'
                : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {preferences.reducedMotion ? 'Reduced Active' : 'Standard Motion'}
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 sjh-accent-text" />
            All themes maintain WCAG AA contrast &amp; tabular numerals.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md sjh-btn-primary px-4 py-1.5 text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
