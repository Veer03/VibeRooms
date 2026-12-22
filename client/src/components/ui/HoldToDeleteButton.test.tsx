import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import HoldToDeleteButton from './HoldToDeleteButton';

describe('HoldToDeleteButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires only after the full hold and cancels when released early', () => {
    const onConfirm = vi.fn();
    render(<HoldToDeleteButton onConfirm={onConfirm} />);
    const button = screen.getByRole('button', { name: /Hold to delete room/i });

    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    expect(button).toHaveAttribute('data-holding', 'true');
    expect(button).toHaveTextContent(/Keep holding to delete/i);

    act(() => {
      vi.advanceTimersByTime(1199);
    });
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.pointerUp(button);
    expect(button).toHaveAttribute('data-holding', 'false');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('data-holding', 'false');
  });

  it('cancels on pointercancel, blur, and Escape', () => {
    const onConfirm = vi.fn();
    render(<HoldToDeleteButton onConfirm={onConfirm} />);
    const button = screen.getByRole('button', { name: /Hold to delete room/i });

    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerCancel(button);
    expect(button).toHaveAttribute('data-holding', 'false');

    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    fireEvent.blur(button);
    expect(button).toHaveAttribute('data-holding', 'false');

    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(button).toHaveAttribute('data-holding', 'false');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('supports holding Space or Enter from the keyboard', () => {
    const onConfirm = vi.fn();
    render(<HoldToDeleteButton onConfirm={onConfirm} />);
    const button = screen.getByRole('button', { name: /Hold to delete room/i });

    fireEvent.keyDown(button, { key: ' ' });
    expect(button).toHaveAttribute('data-holding', 'true');
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(button, { key: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.keyUp(button, { key: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
