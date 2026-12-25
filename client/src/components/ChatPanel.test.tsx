import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ChatPanel from './ChatPanel';

describe('ChatPanel', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('inserts an emoji at the cursor and sends the message', () => {
    const onSend = vi.fn();
    render(<ChatPanel messages={[]} onSend={onSend} />);

    const input = screen.getByLabelText('Chat message') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'hello world' } });
    input.setSelectionRange(5, 5);

    fireEvent.click(screen.getByRole('button', { name: 'Add emoji' }));
    const dialog = screen.getByRole('dialog', { name: 'Emoji picker' });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Party' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert 🎉' }));

    expect(input.value).toBe('hello🎉 world');
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(5 + '🎉'.length);

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledWith('hello🎉 world');
    expect(input.value).toBe('');
    expect(screen.queryByRole('dialog', { name: 'Emoji picker' })).not.toBeInTheDocument();
  });

  it('toggles the picker and closes it on an outside click', () => {
    render(<ChatPanel messages={[]} onSend={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Add emoji' });

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Emoji picker' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog', { name: 'Emoji picker' })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Emoji picker' })).not.toBeInTheDocument();
  });

  it('allows sending an emoji-only message', () => {
    const onSend = vi.fn();
    render(<ChatPanel messages={[]} onSend={onSend} />);

    const input = screen.getByLabelText('Chat message');
    fireEvent.change(input, { target: { value: '🔥' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSend).toHaveBeenCalledWith('🔥');
  });

  it('disables the emoji trigger when chat is disabled', () => {
    render(<ChatPanel messages={[]} onSend={vi.fn()} disabled />);
    expect(screen.getByRole('button', { name: 'Add emoji' })).toBeDisabled();
  });
});
