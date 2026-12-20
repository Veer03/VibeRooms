import { describe, expect, it } from 'vitest';
import { FALLBACK_LOVE_NOTE, getLoveNote, resolveLoveNote } from './loveNote';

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

  it('always returns complete, non-empty content in the app', () => {
    const note = getLoveNote();
    expect(note.eyebrow.length).toBeGreaterThan(0);
    expect(note.title.length).toBeGreaterThan(0);
    expect(note.message.length).toBeGreaterThan(0);
    expect(note.signature.length).toBeGreaterThan(0);
  });
});
