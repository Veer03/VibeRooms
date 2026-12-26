import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { NetflixCodeResult } from '@viberooms/shared';
import NetflixNightDialog, { formatNetflixCode, publicHttpsUrl } from './NetflixNightDialog';

const baseProps = {
  open: true,
  onClose: () => {},
  roomId: 'room-1',
  roomName: 'Cozy Corner',
};

describe('NetflixNightDialog', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it('requests a one-time code, copies it, and can request a new one', async () => {
    const onRequestCode = vi
      .fn<(roomId: string) => Promise<NetflixCodeResult>>()
      .mockResolvedValueOnce({
        ok: true,
        code: 'ABCDEFGH',
        expiresAt: Date.now() + 10 * 60 * 1000,
        roomId: 'room-1',
      })
      .mockResolvedValueOnce({
        ok: true,
        code: 'JKLMNPQR',
        expiresAt: Date.now() + 10 * 60 * 1000,
        roomId: 'room-1',
      });

    render(<NetflixNightDialog {...baseProps} onRequestCode={onRequestCode} />);

    expect(screen.getByRole('dialog', { name: 'Netflix night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download ZIP · coming soon' })).toBeDisabled();
    expect(screen.getByText('Load unpacked')).toBeInTheDocument();
    expect(screen.getByText(/Firefox needs a separately signed add-on/)).toBeInTheDocument();
    expect(await screen.findByLabelText('Netflix pairing code')).toHaveTextContent('ABCD-EFGH');
    expect(onRequestCode).toHaveBeenCalledWith('room-1');
    expect(screen.getByText(/Single use · expires in \d+:\d{2}/)).toBeInTheDocument();
    expect(screen.getByText(/voice stays in this VibeRooms tab/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ABCD-EFGH'),
    );
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'New code' }));
    expect(await screen.findByLabelText('Netflix pairing code')).toHaveTextContent('JKLM-NPQR');
    expect(onRequestCode).toHaveBeenCalledTimes(2);
  });

  it('shows an error and retries', async () => {
    const onRequestCode = vi
      .fn<(roomId: string) => Promise<NetflixCodeResult>>()
      .mockResolvedValueOnce({ ok: false, error: 'Netflix Sync only works in private rooms' })
      .mockResolvedValueOnce({
        ok: true,
        code: 'PQRSTUVW',
        expiresAt: Date.now() + 60_000,
        roomId: 'room-1',
      });

    render(<NetflixNightDialog {...baseProps} onRequestCode={onRequestCode} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Netflix Sync only works in private rooms',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Netflix pairing code')).toHaveTextContent('PQRS-TUVW');
  });

  it('treats an expired code as unusable until a new one is generated', async () => {
    const onRequestCode = vi.fn().mockResolvedValue({
      ok: true,
      code: 'WXYZ2345',
      expiresAt: Date.now() - 1,
      roomId: 'room-1',
    } satisfies NetflixCodeResult);

    render(<NetflixNightDialog {...baseProps} onRequestCode={onRequestCode} />);

    expect(await screen.findByText(/This code expired/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'New code' })).toBeEnabled();
  });

  it('closes with Done', async () => {
    const onClose = vi.fn();
    const onRequestCode = vi.fn().mockResolvedValue({
      ok: true,
      code: 'ABCDEFGH',
      expiresAt: Date.now() + 60_000,
      roomId: 'room-1',
    } satisfies NetflixCodeResult);

    render(
      <NetflixNightDialog {...baseProps} onClose={onClose} onRequestCode={onRequestCode} />,
    );
    await screen.findByLabelText('Netflix pairing code');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('formats codes for display', () => {
    expect(formatNetflixCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(formatNetflixCode('SHORT')).toBe('SHORT');
  });

  it('only accepts secure public distribution links', () => {
    expect(publicHttpsUrl('https://example.com/extension.zip')).toBe(
      'https://example.com/extension.zip',
    );
    expect(publicHttpsUrl('http://example.com/extension.zip')).toBeUndefined();
    expect(publicHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(publicHttpsUrl(undefined)).toBeUndefined();
  });
});
