/**
 * Secret keyboard sequence for the hidden love note.
 *
 * Two ways to unlock it:
 *  1. Tap and release Ctrl+Shift cleanly (no other key in between), then type
 *     the secret word within a few seconds.
 *  2. Hold Ctrl+Shift (or Cmd+Shift) and type the secret word.
 *
 * The detector is deliberately pure (no DOM listeners) so it can be unit
 * tested and wired into the app's global key listeners.
 */
export const SECRET_WORD = 'dumd';

/** How long a clean Ctrl+Shift tap keeps the word listener armed. */
export const ARM_WINDOW_MS = 5000;

export type SecretKeyResult = 'pass' | 'eat' | 'fire';

export type SecretKeyEvent = {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  repeat?: boolean;
};

export type EasterEggDetector = {
  keyDown(event: SecretKeyEvent): SecretKeyResult;
  keyUp(event: Pick<SecretKeyEvent, 'key'>): void;
  reset(): void;
};

type ModifierKey = 'Control' | 'Shift' | 'Alt' | 'Meta';

function modifierOf(key: string): ModifierKey | null {
  switch (key) {
    case 'Control':
      return 'Control';
    case 'Shift':
      return 'Shift';
    case 'Alt':
      return 'Alt';
    case 'Meta':
      return 'Meta';
    default:
      return null;
  }
}

/** Typing the sequence into a text field should never trigger the surprise. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (
    target.closest(
      '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
    ) !== null
  );
}

export function createEasterEggDetector(
  now: () => number = () => Date.now(),
): EasterEggDetector {
  let heldCtrl = false;
  let heldShift = false;
  let heldAlt = false;
  let heldMeta = false;

  // A "chord" is Ctrl+Shift (or Cmd+Shift) being held. It only arms the tap
  // listener when both keys go down and come back up without another key.
  let inChord = false;
  let chordClean = false;
  let heldProgress = 0;

  let armedUntil = 0;
  let tapProgress = 0;

  function clearChord() {
    inChord = false;
    chordClean = false;
    heldProgress = 0;
  }

  function reset() {
    heldCtrl = false;
    heldShift = false;
    heldAlt = false;
    heldMeta = false;
    clearChord();
    armedUntil = 0;
    tapProgress = 0;
  }

  function arm() {
    armedUntil = now() + ARM_WINDOW_MS;
    tapProgress = 0;
    heldProgress = 0;
  }

  function advanceTap(key: string): SecretKeyResult {
    if (!armedUntil) return 'pass';
    if (now() > armedUntil) {
      armedUntil = 0;
      tapProgress = 0;
      return 'pass';
    }
    if (!/^[a-z]$/.test(key)) {
      tapProgress = 0;
      return 'pass';
    }
    if (key === SECRET_WORD[tapProgress]) {
      tapProgress += 1;
      if (tapProgress === SECRET_WORD.length) {
        reset();
        return 'fire';
      }
      return 'pass';
    }
    // A wrong letter starts the word over, but only from the first letter.
    tapProgress = key === SECRET_WORD[0] ? 1 : 0;
    return 'pass';
  }

  function advanceHeld(key: string): SecretKeyResult {
    if (key === SECRET_WORD[heldProgress]) {
      heldProgress += 1;
      if (heldProgress === SECRET_WORD.length) {
        reset();
        return 'fire';
      }
    } else {
      heldProgress = key === SECRET_WORD[0] ? 1 : 0;
    }
    return SECRET_WORD.includes(key) ? 'eat' : 'pass';
  }

  function keyDown(event: SecretKeyEvent): SecretKeyResult {
    const modifier = modifierOf(event.key);

    if (modifier) {
      if (modifier === 'Control') heldCtrl = true;
      else if (modifier === 'Shift') heldShift = true;
      else if (modifier === 'Alt') heldAlt = true;
      else heldMeta = true;

      // Alt makes it a different shortcut, so a clean tap cannot include it.
      if (heldAlt) {
        if (inChord) chordClean = false;
        return 'pass';
      }

      if (heldShift && (heldCtrl || heldMeta)) {
        if (!inChord) {
          inChord = true;
          chordClean = true;
          heldProgress = 0;
        }
      }
      return 'pass';
    }

    // Any non-modifier key means this was not a clean tap of Ctrl+Shift.
    if (inChord) chordClean = false;

    if (event.key === 'Escape') {
      reset();
      return 'pass';
    }

    const chordHeld =
      event.shiftKey && (event.ctrlKey || event.metaKey) && !event.altKey;
    if (chordHeld) {
      if (event.key.length !== 1) return 'pass';
      const key = event.key.toLowerCase();
      if (event.repeat) return SECRET_WORD.includes(key) ? 'eat' : 'pass';
      return advanceHeld(key);
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      // An unrelated shortcut drops any half-typed progress.
      tapProgress = 0;
      return 'pass';
    }

    if (event.repeat) return 'pass';

    return advanceTap(event.key.toLowerCase());
  }

  function keyUp(event: Pick<SecretKeyEvent, 'key'>): void {
    const modifier = modifierOf(event.key);
    if (!modifier) return;

    if (modifier === 'Control') heldCtrl = false;
    else if (modifier === 'Shift') heldShift = false;
    else if (modifier === 'Alt') heldAlt = false;
    else heldMeta = false;

    if (!inChord) return;

    const chordStillHeld = heldShift && (heldCtrl || heldMeta) && !heldAlt;
    if (chordStillHeld) return;

    const clean = chordClean && !heldAlt && !heldMeta;
    clearChord();
    if (clean) arm();
  }

  return { keyDown, keyUp, reset };
}
