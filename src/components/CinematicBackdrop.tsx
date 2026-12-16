import type { ThemeId } from '../types';

export function CinematicBackdrop({ theme }: { theme: ThemeId }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Top-right atmospheric rim glow */}
      <div
        className="absolute -right-24 -top-24 h-96 w-96 rounded-full blur-3xl opacity-75"
        style={{
          background:
            'radial-gradient(circle, var(--sjh-glow-1) 0%, transparent 70%)',
        }}
      />
      {/* Bottom-left secondary rim glow */}
      <div
        className="absolute -bottom-32 left-16 h-96 w-96 rounded-full blur-3xl opacity-60"
        style={{
          background:
            'radial-gradient(circle, var(--sjh-glow-2) 0%, transparent 72%)',
        }}
      />

      {/* Original geometric architectural HUD / horizon vector linework */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.14]"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="sjhGridGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sjh-accent-2)" stopOpacity="0.6" />
            <stop offset="100%" stopColor="var(--sjh-accent)" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {theme !== 'minimal-dark' && (
          <>
            {/* Precision orbital telemetry arcs */}
            <circle
              cx="1240"
              cy="140"
              r="240"
              stroke="url(#sjhGridGrad)"
              strokeWidth="1"
              strokeDasharray="6 10"
            />
            <circle
              cx="1240"
              cy="140"
              r="340"
              stroke="var(--sjh-accent)"
              strokeOpacity="0.22"
              strokeWidth="0.75"
            />
            {/* Angular skyline / horizon vectors */}
            <path
              d="M0 780 L280 780 L360 720 L690 720 L740 760 L1120 760 L1210 695 L1440 695"
              stroke="url(#sjhGridGrad)"
              strokeWidth="1"
            />
            <path
              d="M980 0 L980 90 L1045 155 L1440 155"
              stroke="var(--sjh-accent-2)"
              strokeOpacity="0.25"
              strokeWidth="1"
            />
          </>
        )}

        {/* Subtle technical reference crosshairs */}
        <path
          d="M120 180 H156 M138 162 V198"
          stroke="var(--sjh-accent-2)"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
        <path
          d="M1290 620 H1326 M1308 602 V638"
          stroke="var(--sjh-accent-text)"
          strokeOpacity="0.3"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}
