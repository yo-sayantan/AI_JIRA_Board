import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { JiraData } from '../../types'
import { DIGEST_KINDS, buildDigest, digestText, factsForAi, ymd, type Digest, type DigestKind, type DigestTone, type ReleasePeriod } from '../../lib/digest'
import type { TicketLookup } from '../../lib/moveRules'
import { getDigests, requestDigest, type DigestResult } from '../../lib/runner'
import { relTime } from '../../lib/format'
import { lift, readable, selectedStyle, tint } from '../../lib/tone'
import { COLLAPSE, DIALOG, PRESSABLE, SCRIM } from '../../lib/motion'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { SafeHtml } from '../common/ui'
import { CheckIcon, CopyIcon, SparkleIcon } from '../common/Icons'

const AI = '#a855f7'
const TONE: Record<DigestTone, string> = { ok: '#16a34a', warn: '#d97706', bad: '#e11d48', info: '#2f86ff' }
const PERIODS: ReadonlyArray<{ key: ReleasePeriod; label: string }> = [
  { key: 'sprint', label: 'This sprint' },
  { key: '14d', label: '14 days' },
  { key: '30d', label: '30 days' },
]
const POLL_MS = 3000
const POLL_LIMIT_MS = 4 * 60_000

/**
 * The Daily kit — the meetings around the work (stand-up, review prep, sprint demo, release notes), built from the board's
 * own data. The plain kit (lib/digest.ts) shows at once and works everywhere; "Write with AI" sends the same facts to the AI
 * intern, whose write-up replaces it (a cross-fade) and can be copied straight into Teams, email or Confluence.
 */
export function DailyKit({
  open,
  onClose,
  data,
  lookup,
  requiredApprovals,
  onOpen,
  pauseEsc,
  ai,
}: {
  open: boolean
  onClose: () => void
  data: JiraData
  lookup?: TicketLookup
  requiredApprovals: number
  onOpen: (key: string) => void
  /** A ticket drawer is layered on top: Esc closes only that. */
  pauseEsc?: boolean
  /** Whether "Write with AI" can run — and, when it cannot, why (shown instead of the button's action). */
  ai: { available: boolean; reason?: string }
}) {
  const [kind, setKind] = useState<DigestKind>('standup')
  const [period, setPeriod] = useState<ReleasePeriod>('sprint')
  const [view, setView] = useState<'ai' | 'facts'>('ai')
  const [results, setResults] = useState<Record<string, DigestResult>>({})
  const [note, setNote] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pollSince, setPollSince] = useState<number | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const pauseRef = useRef(false)
  pauseRef.current = !!pauseEsc
  useDialogFocus(open, panelRef)

  const digest: Digest = useMemo(() => buildDigest(kind, data, { requiredApprovals, period, lookup }), [kind, data, requiredApprovals, period, lookup])
  const meta = DIGEST_KINDS.find((k) => k.key === kind)!
  const result = results[kind]
  const pending = result?.state === 'queued' || result?.state === 'running'
  const hasAi = !!result?.html
  const showing = hasAi && view === 'ai' ? 'ai' : 'facts'

  // Esc closes the kit unless a ticket drawer sits on top of it.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pauseRef.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // The last AI write-ups, when the kit opens.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void getDigests().then((d) => {
      if (!cancelled && d) setResults(d)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  // While a write-up is queued or running: ask again every few seconds, for a few minutes at most.
  useEffect(() => {
    if (!open || pollSince === null) return
    const id = window.setInterval(() => {
      void getDigests().then((d) => {
        if (d) setResults(d)
        const busy = d && Object.values(d).some((r) => r.state === 'queued' || r.state === 'running')
        if (!busy || Date.now() - pollSince > POLL_LIMIT_MS) setPollSince(null)
      })
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [open, pollSince])

  const selectKind = (k: DigestKind) => {
    setKind(k)
    setNote(null)
    setCopied(false)
    setView('ai')
  }

  const writeWithAi = async () => {
    setNote(null)
    if (!ai.available) {
      setNote(ai.reason ?? 'The AI is not available.')
      return
    }
    setResults((r) => ({ ...r, [kind]: { ...r[kind], state: 'queued' } }))
    const res = await requestDigest(kind, factsForAi(digest.facts))
    if (!res.ok) {
      setResults((r) => ({ ...r, [kind]: { ...r[kind], state: 'failed', error: res.error } }))
      setNote(res.error ?? 'The AI intern did not take the request.')
      return
    }
    setView('ai')
    setPollSince(Date.now())
  }

  const copy = async () => {
    const text = showing === 'ai' ? htmlToText(result?.html ?? '') : digestText(digest)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setNote('The browser did not allow copying — select the text and copy it instead.')
    }
  }

  const stale = hasAi && result?.factsDate && result.factsDate !== ymd(Date.now())
  const aiLabel = pending ? (result?.state === 'running' ? 'Writing…' : 'Queued…') : hasAi ? 'Write again with AI' : 'Write with AI'

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[45] flex justify-center overflow-hidden p-2 sm:p-5">
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" {...SCRIM} onClick={onClose} />
          <motion.div
            {...DIALOG}
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Daily kit"
            className="jb-dialog-panel relative flex max-h-full w-full max-w-[1040px] flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--bg)] shadow-2xl"
          >
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${DIGEST_KINDS.map((k) => k.color).join(', ')})` }} aria-hidden />

            {/* header */}
            <div className="shrink-0 border-b border-[var(--line)] px-6 pb-4 pt-5" style={{ background: `radial-gradient(120% 140% at 0% 0%, ${tint(meta.color, 0.16)}, transparent 70%)` }}>
              <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ background: tint(AI, 0.16), boxShadow: `inset 0 0 0 1px ${tint(AI, 0.4)}` }}>
                  <SparkleIcon size={20} color={lift(AI)} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[1.375rem] font-black leading-none tracking-tight text-[var(--ink)]">Daily kit</h2>
                  <p className="mt-1.5 text-[0.75rem] font-medium text-[var(--muted)]">Your stand-up, review prep, sprint demo and release notes — from the board, ready to say or paste.</p>
                </div>
                <button
                  onClick={onClose}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] text-[0.9375rem] text-[var(--muted)] transition-colors hover:border-[var(--muted)] hover:text-[var(--ink)]"
                  aria-label="Close the Daily kit"
                >
                  ✕
                </button>
              </div>

              <div role="tablist" aria-label="Kit" className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {DIGEST_KINDS.map((k) => {
                  const on = k.key === kind
                  const r = results[k.key]
                  return (
                    <button
                      key={k.key}
                      role="tab"
                      aria-selected={on}
                      onClick={() => selectKind(k.key)}
                      title={k.hint}
                      className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[0.78125rem] font-bold transition-colors"
                      style={on ? { ...selectedStyle(k.color), borderColor: lift(k.color) } : { borderColor: 'var(--line)', background: 'var(--surface-solid)', color: 'var(--ink-soft)' }}
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: k.color }} aria-hidden />
                      <span className="truncate">{k.label}</span>
                      {r?.html && <SparkleIcon size={11} color={lift(AI)} />}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* toolbar */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--line)] px-6 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.8125rem] font-bold" style={{ color: readable(meta.color) }}>
                  {digest.title}
                </p>
                <p className="truncate text-[0.71875rem] text-[var(--muted)]">{digest.subtitle}</p>
              </div>
              {kind === 'release' && (
                <div role="group" aria-label="Period" className="flex items-center gap-1">
                  {PERIODS.map((p) => (
                    <button
                      key={p.key}
                      aria-pressed={period === p.key}
                      onClick={() => setPeriod(p.key)}
                      className="rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold transition-colors"
                      style={period === p.key ? { ...selectedStyle(meta.color), borderColor: lift(meta.color) } : { borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--surface-solid)' }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              {hasAi && (
                <div role="group" aria-label="Show" className="flex items-center gap-1">
                  {(['ai', 'facts'] as const).map((v) => (
                    <button
                      key={v}
                      aria-pressed={showing === v}
                      onClick={() => setView(v)}
                      className="rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold transition-colors"
                      style={showing === v ? { ...selectedStyle(AI), borderColor: lift(AI) } : { borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--surface-solid)' }}
                    >
                      {v === 'ai' ? 'AI write-up' : 'From the board'}
                    </button>
                  ))}
                </div>
              )}
              <motion.button
                {...PRESSABLE}
                onClick={copy}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[0.75rem] font-bold"
                style={{ borderColor: tint('#0ea5e9', 0.45), background: tint('#0ea5e9', 0.07), color: lift('#0284c7') }}
                aria-live="polite"
              >
                {copied ? <CheckIcon size={13} color="currentColor" /> : <CopyIcon size={13} color="currentColor" />}
                {copied ? 'Copied' : 'Copy'}
              </motion.button>
              <motion.button
                {...PRESSABLE}
                onClick={writeWithAi}
                disabled={pending}
                aria-disabled={!ai.available || pending}
                title={ai.available ? 'Send these facts to the AI intern for a written version (uses the model chosen in Preferences)' : ai.reason}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[0.75rem] font-bold disabled:opacity-70"
                style={{ borderColor: tint(AI, 0.5), background: tint(AI, ai.available ? 0.1 : 0.04), color: lift(AI), opacity: ai.available ? 1 : 0.7 }}
              >
                {pending ? <span className="animate-spin h-3 w-3 rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <SparkleIcon size={13} color="currentColor" />}
                {aiLabel}
              </motion.button>
            </div>

            {(note || result?.state === 'failed' || stale) && (
              <p className="shrink-0 border-b border-[var(--line)] px-6 py-2 text-[0.71875rem]" style={{ color: readable(result?.state === 'failed' || note ? '#d97706' : '#64748b') }} role="status">
                {note ?? (result?.state === 'failed' ? `The AI could not write this one: ${result.error ?? 'unknown error'}` : `This write-up is from ${result?.factsDate}'s board — write again for today.`)}
              </p>
            )}

            {/* body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {showing === 'ai' ? (
                <motion.div key={result?.generatedAt ?? 'ai'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={COLLAPSE} data-kit-ai>
                  <div className="mb-3 flex items-center gap-2 text-[0.65625rem] font-bold uppercase tracking-[0.08em]" style={{ color: lift(AI) }}>
                    <SparkleIcon size={12} color="currentColor" />
                    AI write-up
                    <span className="font-semibold normal-case tracking-normal text-[var(--muted)]">
                      {result?.generatedAt ? `${relTime(result.generatedAt)}` : ''}
                      {result?.generator ? ` · ${result.generator}` : ''}
                    </span>
                  </div>
                  <SafeHtml html={result?.html ?? ''} className="text-[0.875rem] leading-relaxed text-[var(--ink-soft)]" />
                </motion.div>
              ) : (
                <div className="flex flex-col gap-5" data-kit-facts>
                  {digest.sections.map((s) => (
                    <section key={s.id} aria-label={s.title}>
                      <h3 className="mb-2 flex items-center gap-2 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-soft)]">
                        <span className="h-3 w-1 rounded-full" style={{ background: tint(meta.color, 0.6) }} aria-hidden />
                        {s.title}
                        <span className="font-semibold tabular-nums text-[var(--muted)]">{s.items.length}</span>
                      </h3>
                      {s.items.length ? (
                        <ul className="flex flex-col gap-1.5">
                          {s.items.map((it, i) => (
                            <li key={`${it.key ?? ''}-${i}`} className="flex min-w-0 items-baseline gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-solid)] px-3 py-2 text-[0.78125rem]">
                              <span className="mt-[5px] h-1.5 w-1.5 shrink-0 self-start rounded-full" style={{ background: TONE[it.tone ?? 'info'] }} aria-hidden />
                              {it.key && (
                                <button onClick={() => onOpen(it.key!)} className="shrink-0 font-mono text-[0.71875rem] font-bold hover:underline" style={{ color: readable(meta.color) }} title={`Open ${it.key}`}>
                                  {it.key}
                                </button>
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="font-semibold text-[var(--ink)]">{it.title}</span>
                                {it.detail && <span className="text-[var(--muted)]"> — {it.detail}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="rounded-lg border border-dashed border-[var(--line)] px-3 py-2 text-[0.75rem] text-[var(--muted)]">{s.empty}</p>
                      )}
                    </section>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/** The AI's HTML as text for the clipboard: paragraphs and list items on their own lines, bullets as "- ". */
export function htmlToText(html: string): string {
  return html
    .slice(0, 200_000)
    .replace(/<\s*li[^>]{0,1000}>/gi, '\n- ')
    .replace(/<\s*\/\s*(p|ul|ol)\s*>/gi, '\n')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<[^>]{0,1000}>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .concat('\n')
}
