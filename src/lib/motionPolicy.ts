import { MotionGlobalConfig } from 'motion/react'

/**
 * Settings → "Motion & animations". The CSS half of this switch is the `jb-no-anim` class on <html>
 * (styles/index.css), which tames CSS animations and transitions only. This is the other half:
 * most of the board's movement — card entrances, drawer slides, layout shifts, exit animations — is
 * driven by framer-motion in JavaScript, which ignores CSS and, with `reducedMotion="user"`, obeys
 * only the operating system's setting. `skipAnimations` makes every motion animation finish on its
 * first frame, so the toggle genuinely turns movement off (and back on) without a reload.
 */
export function setMotionEnabled(enabled: boolean): void {
  MotionGlobalConfig.skipAnimations = !enabled
}

export function motionEnabled(): boolean {
  return !MotionGlobalConfig.skipAnimations
}

/**
 * Keyboard-initiated actions do not animate (animate skill, step 1: "a disqualifier, not a judgment call" — Raycast has no
 * open/close animation). Esc closes eight things here — the ticket drawer stack, Shipped, Raised, Preferences, the API
 * keys window, the PR report, the scope menu, the section picker — and each would otherwise play its exit animation.
 * One capture-phase listener runs before all of them: it skips motion for the two frames in which the close commits and
 * its exit starts, so whatever Esc closed is simply gone; then the Motion & animations setting is put back exactly as it
 * was. A click on ✕ or a drag still animates — the pointer is a direct manipulation, the key is a command.
 * Returns an uninstall function (tests).
 */
export function installKeyboardInstantClose(target: Window = window): () => void {
  const nextFrame = (cb: () => void) =>
    typeof target.requestAnimationFrame === 'function' ? target.requestAnimationFrame(cb) : target.setTimeout(cb, 16)
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || MotionGlobalConfig.skipAnimations) return
    MotionGlobalConfig.skipAnimations = true
    nextFrame(() => nextFrame(() => { MotionGlobalConfig.skipAnimations = false }))
  }
  target.addEventListener('keydown', onKey, true)
  return () => target.removeEventListener('keydown', onKey, true)
}
