import type { Digest, DigestItem, DigestSection, DigestTone } from '../../lib/digest'
import { lift, readable, tint } from '../../lib/tone'

const TONE: Record<DigestTone, string> = { ok: '#16a34a', warn: '#d97706', bad: '#e11d48', info: '#2f86ff' }

/**
 * A kit's sections as cards: the ones with something in them in a two-column grid (a long one spans both), and every empty
 * one folded into a single "All clear" note at the end — so "No blockers" is still said, without a box of its own.
 */
export function KitSections({ digest, color, onOpen }: { digest: Digest; color: string; onOpen: (key: string) => void }) {
  const full = digest.sections.filter((s) => s.items.length > 0)
  const empty = digest.sections.filter((s) => s.items.length === 0)
  return (
    <div className="flex flex-col gap-4" data-kit-facts>
      {full.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {full.map((s) => (
            <SectionCard key={s.id} s={s} color={color} onOpen={onOpen} wide={full.length === 1 || s.items.length > 10} />
          ))}
        </div>
      )}
      {empty.length > 0 && (
        <section aria-label="All clear" className="rounded-2xl border border-dashed px-4 py-3" style={{ borderColor: tint(TONE.ok, 0.35) }}>
          <h3 className="mb-1.5 text-[0.65625rem] font-extrabold uppercase tracking-[0.1em]" style={{ color: readable(TONE.ok) }}>
            All clear
          </h3>
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {empty.map((s) => (
              <li key={s.id} className="text-[0.75rem] text-[var(--muted)]">
                <span className="font-bold text-[var(--ink-soft)]">{s.title}:</span> {s.empty}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function SectionCard({ s, color, onOpen, wide }: { s: DigestSection; color: string; onOpen: (key: string) => void; wide: boolean }) {
  // A section with a problem in it says so in its colour, whatever kit it belongs to.
  const accent = s.items.some((i) => i.tone === 'bad') ? TONE.bad : s.items.some((i) => i.tone === 'warn') ? TONE.warn : color
  return (
    <section aria-label={s.title} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--surface-solid)] ${wide ? 'lg:col-span-2' : ''}`} style={{ borderColor: tint(accent, 0.3) }}>
      <h3
        className="flex items-center gap-2 border-b px-4 py-2.5 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-soft)]"
        style={{ borderColor: tint(accent, 0.2), background: tint(accent, 0.06) }}
      >
        <span className="h-3 w-1 rounded-full" style={{ background: lift(accent) }} aria-hidden />
        {s.title}
        <span className="ml-auto rounded-full px-1.5 py-px text-[0.625rem] font-black tabular-nums" style={{ background: tint(accent, 0.14), color: readable(accent) }}>
          {s.items.length}
        </span>
      </h3>
      <ul className={`flex flex-col divide-y divide-[var(--line)] ${wide ? 'lg:grid lg:grid-cols-2 lg:divide-y-0' : ''}`}>
        {s.items.map((it, i) => (
          <ItemRow key={`${it.key ?? ''}-${i}`} it={it} color={color} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

function ItemRow({ it, color, onOpen }: { it: DigestItem; color: string; onOpen: (key: string) => void }) {
  const parts = (it.detail ?? '').split(' · ').filter(Boolean).slice(0, 6)
  return (
    <li className="flex min-w-0 gap-2.5 px-4 py-2">
      <span className="mt-[0.4375rem] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: lift(TONE[it.tone ?? 'info']) }} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          {it.key && (
            <button onClick={() => onOpen(it.key!)} className="shrink-0 font-mono text-[0.71875rem] font-bold hover:underline" style={{ color: readable(color) }} title={`Open ${it.key}`}>
              {it.key}
            </button>
          )}
          <span className="min-w-0 truncate text-[0.78125rem] font-semibold text-[var(--ink)]" title={it.title}>
            {it.title}
          </span>
        </div>
        {parts.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {parts.map((p, j) => (
              <span key={j} className="max-w-full break-words rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[0.6875rem] leading-tight text-[var(--ink-soft)]">
                {p}
              </span>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}
