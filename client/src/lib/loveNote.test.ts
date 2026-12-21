import { describe, expect, it } from 'vitest';
import {
  FALLBACK_LOVE_NOTE,
  getLoveNote,
  loveNoteFromEnv,
  parseLoveNoteMessage,
  resolveLoveNote,
} from './loveNote';

describe('love note content', () => {
  it('uses the generic fallback when there is no local override', () => {
    expect(resolveLoveNote()).toEqual(FALLBACK_LOVE_NOTE);
  });

  it('merges a local override over the fallback and ignores blank fields', () => {
    const resolved = resolveLoveNote({
      eyebrow: '  Secret  ',
      title: '   ',
      message: ['  First line  ', '', 'Second line'],
      signature: '',
    });
    expect(resolved).toEqual({
      eyebrow: 'Secret',
      title: FALLBACK_LOVE_NOTE.title,
      message: ['First line', 'Second line'],
      signature: FALLBACK_LOVE_NOTE.signature,
    });
  });

  it('falls back to the generic message when the override has no paragraphs', () => {
    const resolved = resolveLoveNote({ title: 'Custom', message: [] });
    expect(resolved.title).toBe('Custom');
    expect(resolved.message).toEqual(FALLBACK_LOVE_NOTE.message);
  });

  it('parses env messages with newlines, blank-line blocks, and literal \\n escapes', () => {
    expect(parseLoveNoteMessage('One\\nTwo')).toEqual(['One', 'Two']);
    expect(parseLoveNoteMessage('One\n\nTwo\n\nThree')).toEqual(['One', 'Two', 'Three']);
    expect(parseLoveNoteMessage('A wrapped\nparagraph\n\nNext')).toEqual([
      'A wrapped paragraph',
      'Next',
    ]);
    expect(parseLoveNoteMessage('   ')).toEqual([]);
  });

  it('reads VITE_LOVE_NOTE_* variables and lets env override the local file', () => {
    const env = loveNoteFromEnv({
      VITE_LOVE_NOTE_EYEBROW: 'Psst',
      VITE_LOVE_NOTE_TITLE: 'Env title',
      VITE_LOVE_NOTE_MESSAGE: 'Env first\\nEnv second',
      VITE_LOVE_NOTE_SIGNATURE: 'Env signature',
    });
    expect(env).toEqual({
      eyebrow: 'Psst',
      title: 'Env title',
      message: ['Env first', 'Env second'],
      signature: 'Env signature',
    });

    const resolved = resolveLoveNote(
      { title: 'Local title', message: ['Local line'] },
      { title: 'Env title', message: ['Env line'] },
    );
    expect(resolved.title).toBe('Env title');
    expect(resolved.message).toEqual(['Env line']);
    expect(resolved.eyebrow).toBe(FALLBACK_LOVE_NOTE.eyebrow);
    expect(resolved.signature).toBe(FALLBACK_LOVE_NOTE.signature);
  });

  it('ignores blank env values so partial env setups keep the fallback fields', () => {
    const resolved = resolveLoveNote(null, loveNoteFromEnv({ VITE_LOVE_NOTE_TITLE: '  ' }));
    expect(resolved).toEqual(FALLBACK_LOVE_NOTE);
  });

  it('always returns complete, non-empty content in the app', () => {
    const note = getLoveNote();
    expect(note.eyebrow.length).toBeGreaterThan(0);
    expect(note.title.length).toBeGreaterThan(0);
    expect(note.message.length).toBeGreaterThan(0);
    expect(note.signature.length).toBeGreaterThan(0);
  });
});
