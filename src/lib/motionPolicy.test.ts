// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applySettings, loadSettings } from './settings'
import { installKeyboardInstantClose, motionEnabled, setMotionEnabled } from './motionPolicy'

afterEach(() => {
  setMotionEnabled(true)
  document.documentElement.className = ''
})

describe('Motion & animations switch', () => {
  it('turns off BOTH halves: the CSS class and framer-motion\'s JavaScript animations', () => {
    const s = loadSettings()
    applySettings({ ...s, features: { ...s.features, animations: false } })
    expect(document.documentElement.classList.contains('jb-no-anim')).toBe(true)
    // The class alone only tames CSS; motion's JS-driven animations need the master switch.
    expect(motionEnabled()).toBe(false)
  })

  it('turns both back on without a reload', () => {
    const s = loadSettings()
    applySettings({ ...s, features: { ...s.features, animations: false } })
    applySettings({ ...s, features: { ...s.features, animations: true } })
    expect(document.documentElement.classList.contains('jb-no-anim')).toBe(false)
    expect(motionEnabled()).toBe(true)
  })

  it('is on by default', () => {
    applySettings(loadSettings())
    expect(motionEnabled()).toBe(true)
  })
})


describe('Esc closes without animating', () => {
  const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  afterEach(() => vi.useRealTimers())

  it('skips motion for the frames in which the close starts, then gives it back', () => {
    vi.useFakeTimers()
    const frames: FrameRequestCallback[] = []
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb))
    const uninstall = installKeyboardInstantClose(window)
    let seenByHandler: boolean | null = null
    const handler = () => { seenByHandler = motionEnabled() }
    window.addEventListener('keydown', handler)   // a component's Esc handler, registered after (bubble phase)
    press('Escape')
    expect(seenByHandler).toBe(false)              // the close runs with motion off — its exit is instant
    frames.shift()!(0)
    expect(motionEnabled()).toBe(false)            // still off while the exit starts…
    frames.shift()!(0)
    expect(motionEnabled()).toBe(true)             // …then back to the setting
    window.removeEventListener('keydown', handler)
    uninstall()
    raf.mockRestore()
  })

  it('leaves other keys alone, and never turns motion back ON when the switch has it off', () => {
    const uninstall = installKeyboardInstantClose(window)
    press('/')
    expect(motionEnabled()).toBe(true)
    setMotionEnabled(false)
    press('Escape')
    return new Promise<void>((done) => setTimeout(() => { expect(motionEnabled()).toBe(false); uninstall(); done() }, 60))
  })
})
