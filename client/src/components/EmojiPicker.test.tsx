import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import EmojiPicker from './EmojiPicker';
import { RECENT_EMOJIS_KEY } from '../lib/emoji';

describe('EmojiPicker', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows categories and picks an emoji from the active category', () => {
    const onPick = vi.fn();
    render(<EmojiPicker onPick={onPick} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Emoji picker' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Smileys' })).toHaveAttribute('aria-selected', 'true');

    const panel = screen.getByRole('tabpanel', { name: 'Smileys' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Insert 😂' }));

    expect(onPick).toHaveBeenCalledWith('😂');
    expect(JSON.parse(localStorage.getItem(RECENT_EMOJIS_KEY) ?? '[]')).toEqual(['😂']);
    expect(screen.getByText('Recent')).toBeInTheDocument();
  });

  it('switches categories and remembers recents across reopen', () => {
    const onPick = vi.fn();
    const { unmount } = render(<EmojiPicker onPick={onPick} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Hearts' }));
    expect(screen.getByRole('tab', { name: 'Hearts' })).toHaveAttribute('aria-selected', 'true');
    const heartsPanel = screen.getByRole('tabpanel', { name: 'Hearts' });
    expect(within(heartsPanel).getByRole('button', { name: 'Insert ❤️' })).toBeInTheDocument();
    expect(within(heartsPanel).queryByRole('button', { name: 'Insert 😂' })).not.toBeInTheDocument();

    fireEvent.click(within(heartsPanel).getByRole('button', { name: 'Insert ❤️' }));
    expect(onPick).toHaveBeenCalledWith('❤️');

    unmount();
    render(<EmojiPicker onPick={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Recent')).toBeInTheDocument();
    // Recent row shows ❤️ at the top of the picker.
    const dialog = screen.getByRole('dialog', { name: 'Emoji picker' });
    expect(within(dialog).getAllByRole('button', { name: 'Insert ❤️' })).toHaveLength(1);
  });

  it('closes on Escape, outside pointerdown, and ignores its own trigger', () => {
    const onClose = vi.fn();
    render(
      <>
        <button type="button" data-emoji-trigger="true">
          open
        </button>
        <EmojiPicker onPick={vi.fn()} onClose={onClose} />
      </>,
    );

    fireEvent.pointerDown(screen.getByText('open'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.pointerDown(screen.getByRole('dialog', { name: 'Emoji picker' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
