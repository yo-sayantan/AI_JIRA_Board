import { BRANDING } from '../../lib/appConfig'

/** Very thin, fixed footer — credits + a pastel "made by" badge (text/link from config.json). */
export function Footer() {
  return (
    <footer className="fixed inset-x-2 bottom-2 z-30 flex h-9 items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/85 px-4 text-[0.6875rem] text-[var(--muted)] backdrop-blur-xl">
      <span className="min-w-0 flex-1 truncate">{BRANDING.tagline}</span>

      <span className="hidden shrink-0 items-center gap-2 sm:flex">
        <span>
          <kbd className="rounded border border-[var(--line)] px-1">/</kbd> search
        </span>
        <span>
          <kbd className="rounded border border-[var(--line)] px-1">r</kbd> refresh
        </span>
      </span>

      {/* Only when the config names someone — an unset badge would otherwise render as an
          empty pill linking nowhere for anyone who cloned this without setting branding. */}
      {BRANDING.badgeText && (
        <a
          href={BRANDING.badgeUrl || undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="jb-flow-btn inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-[3px] text-[0.6875rem] font-extrabold tracking-tight ring-1 ring-white/25"
          title={BRANDING.badgeTitle}
        >
          {BRANDING.badgeText}
        </a>
      )}
    </footer>
  )
}
