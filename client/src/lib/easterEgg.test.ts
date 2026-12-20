import { describe, expect, it } from 'vitest';
import {
  ARM_WINDOW_MS,
  createEasterEggDetector,
  isEditableTarget,
  SECRET_WORD,
  type EasterEggDetector,
  type SecretKeyEvent,
} from './easterEgg';

type Mods = Partial<
  Pick<SecretKeyEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'repeat'>
>;

function key(name: string, mods: Mods = {}): SecretKeyEvent {
  return {
    key: name,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ...mods,
  };
}

function tapArm(detector: EasterEggDetector) {
  detector.keyDown(key('Control', { ctrlKey: true }));
  detector.keyDown(key('Shift', { ctrlKey: true, shiftKey: true }));
  detector.keyUp(key('Shift'));
  detector.keyUp(key('Control'));
}

function typeWord(detector: EasterEggDetector, word = SECRET_WORD) {
  return word.split('').map((char) => detector.keyDown(key(char)));
}

describe('easter egg detector', () => {
  it('fires after a clean Ctrl+Shift tap followed by the secret word', () => {
    const detector = createEasterEggDetector();
    tapArm(detector);

    const results = typeWord(detector);
    expect(results.slice(0, -1)).toEqual(['pass', 'pass', 'pass']);
    expect(results.at(-1)).toBe('fire');
  });

  it('fires while Ctrl+Shift is held and eats the shortcut keys', () => {
    const detector = createEasterEggDetector();
    detector.keyDown(key('Control', { ctrlKey: true }));
    detector.keyDown(key('Shift', { ctrlKey: true, shiftKey: true }));

    const results = SECRET_WORD.split('').map((char) =>
      detector.keyDown(key(char, { ctrlKey: true, shiftKey: true })),
    );
    expect(results).toEqual(['eat', 'eat', 'eat', 'fire']);

    detector.keyUp(key('Shift'));
    detector.keyUp(key('Control'));
  });

  it('supports Cmd+Shift held and shifted capitals', () => {
    const detector = createEasterEggDetector();
    detector.keyDown(key('Meta', { metaKey: true }));
    detector.keyDown(key('Shift', { metaKey: true, shiftKey: true }));
    const held = SECRET_WORD.toUpperCase()
      .split('')
      .map((char) => detector.keyDown(key(char, { metaKey: true, shiftKey: true })));
    expect(held.at(-1)).toBe('fire');

    tapArm(detector);
    const results = SECRET_WORD.toUpperCase()
      .split('')
      .map((char) => detector.keyDown(key(char, { shiftKey: true })));
    expect(results.at(-1)).toBe('fire');
  });

  it('does not arm when another key is pressed during the chord', () => {
    const detector = createEasterEggDetector();
    detector.keyDown(key('Control', { ctrlKey: true }));
    detector.keyDown(key('Shift', { ctrlKey: true, shiftKey: true }));
    detector.keyDown(key('k', { ctrlKey: true, shiftKey: true }));
    detector.keyUp(key('Shift'));
    detector.keyUp(key('Control'));

    expect(typeWord(detector)).not.toContain('fire');
  });

  it('restarts the word on a wrong letter while armed', () => {
    const detector = createEasterEggDetector();
    tapArm(detector);

    expect(typeWord(detector, 'dux')).not.toContain('fire');
    expect(typeWord(detector, 'dumd').at(-1)).toBe('fire');
  });

  it('does not fire the wrong word', () => {
    const detector = createEasterEggDetector();
    tapArm(detector);
    expect(typeWord(detector, 'dump')).not.toContain('fire');
  });

  it('expires the armed word after the arm window', () => {
    let clock = 1_000;
    const detector = createEasterEggDetector(() => clock);
    tapArm(detector);

    clock += ARM_WINDOW_MS + 1;
    expect(typeWord(detector)).not.toContain('fire');
  });

  it('stays armed within the window', () => {
    let clock = 1_000;
    const detector = createEasterEggDetector(() => clock);
    tapArm(detector);

    clock += ARM_WINDOW_MS - 1;
    expect(typeWord(detector).at(-1)).toBe('fire');
  });

  it('Escape, reset, and unrelated shortcuts cancel armed progress', () => {
    const detector = createEasterEggDetector();
    tapArm(detector);
    typeWord(detector, 'du');
    expect(detector.keyDown(key('Escape'))).toBe('pass');
    expect(typeWord(detector, 'md')).not.toContain('fire');

    tapArm(detector);
    typeWord(detector, 'du');
    detector.reset();
    expect(typeWord(detector, 'md')).not.toContain('fire');

    tapArm(detector);
    detector.keyDown(key('d', { ctrlKey: true }));
    expect(typeWord(detector, 'umd')).not.toContain('fire');

    tapArm(detector);
    expect(typeWord(detector).at(-1)).toBe('fire');
  });

  it('ignores auto-repeat keydowns', () => {
    const detector = createEasterEggDetector();
    tapArm(detector);
    detector.keyDown(key('d', { repeat: true }));
    detector.keyDown(key('u', { repeat: true }));
    detector.keyDown(key('m', { repeat: true }));
    detector.keyDown(key('d', { repeat: true }));
    expect(typeWord(detector).at(-1)).toBe('fire');

    detector.keyDown(key('Control', { ctrlKey: true }));
    detector.keyDown(key('Shift', { ctrlKey: true, shiftKey: true }));
    const repeated = [1, 2, 3, 4].map(() =>
      detector.keyDown(key('d', { ctrlKey: true, shiftKey: true, repeat: true })),
    );
    expect(repeated).toEqual(['eat', 'eat', 'eat', 'eat']);
  });

  it('never fires after Alt is added to the chord', () => {
    const detector = createEasterEggDetector();
    detector.keyDown(key('Control', { ctrlKey: true }));
    detector.keyDown(key('Shift', { ctrlKey: true, shiftKey: true }));
    detector.keyDown(key('Alt', { ctrlKey: true, shiftKey: true, altKey: true }));
    detector.keyUp(key('Alt'));
    detector.keyUp(key('Shift'));
    detector.keyUp(key('Control'));

    expect(typeWord(detector)).not.toContain('fire');
  });
});

describe('isEditableTarget', () => {
  it('recognizes form fields, contenteditable nodes, and plain elements', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    expect(isEditableTarget(editable)).toBe(true);

    expect(isEditableTarget(document.createElement('div'))).toBe(false);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(window)).toBe(false);
  });
});
