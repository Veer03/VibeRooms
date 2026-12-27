import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { NetflixCodeResult } from '@viberooms/shared';
import NetflixNightDialog, { formatNetflixCode } from './NetflixNightDialog';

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

    expect(screen.getByRole('dialog', { name: 'Watch night' })).toBeInTheDocument();
    const zipLink = screen.getByRole('link', { name: 'Download ZIP' });
    expect(zipLink).toHaveAttribute('href', '/viberooms-netflix-sync.zip');
    expect(zipLink).toHaveAttribute('download', 'viberooms-netflix-sync.zip');
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'How to install' })).toBeEnabled();
    expect(await screen.findByLabelText('Watch night pairing code')).toHaveTextContent('ABCD-EFGH');
    expect(onRequestCode).toHaveBeenCalledWith('room-1');
    expect(screen.getByText(/Single use · expires in \d+:\d{2}/)).toBeInTheDocument();
    expect(screen.getByText(/voice stays in this VibeRooms tab/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ABCD-EFGH'),
    );
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'New code' }));
    expect(await screen.findByLabelText('Watch night pairing code')).toHaveTextContent('JKLM-NPQR');
    expect(onRequestCode).toHaveBeenCalledTimes(2);
  });

  it('shows an error and retries', async () => {
    const onRequestCode = vi
      .fn<(roomId: string) => Promise<NetflixCodeResult>>()
      .mockResolvedValueOnce({ ok: false, error: 'VibeRooms Sync only works in private rooms' })
      .mockResolvedValueOnce({
        ok: true,
        code: 'PQRSTUVW',
        expiresAt: Date.now() + 60_000,
        roomId: 'room-1',
      });

    render(<NetflixNightDialog {...baseProps} onRequestCode={onRequestCode} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'VibeRooms Sync only works in private rooms',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Watch night pairing code')).toHaveTextContent('PQRS-TUVW');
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
    await screen.findByLabelText('Watch night pairing code');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the free install guide, switches browsers, and returns to pairing with the same code', async () => {
    const onRequestCode = vi.fn().mockResolvedValue({
      ok: true,
      code: 'ABCDEFGH',
      expiresAt: Date.now() + 60_000,
      roomId: 'room-1',
    } satisfies NetflixCodeResult);

    render(<NetflixNightDialog {...baseProps} onRequestCode={onRequestCode} />);
    expect(await screen.findByLabelText('Watch night pairing code')).toHaveTextContent('ABCD-EFGH');

    fireEvent.click(screen.getByRole('button', { name: 'How to install' }));
    const guide = screen.getByRole('dialog', { name: 'Install VibeRooms Sync' });
    expect(guide).toHaveTextContent('no browser store account or fee');
    expect(screen.getByRole('tab', { name: 'Chrome / Edge / Brave' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(guide).toHaveTextContent('Load unpacked');
    expect(guide).toHaveTextContent('chrome://extensions');
    expect(guide).toHaveTextContent('edge://extensions');
    expect(guide).toHaveTextContent('viberooms-netflix-sync.zip');
    expect(guide).toHaveTextContent('v0.3.0');
    expect(guide).toHaveTextContent(/always downloads the latest version/i);
    expect(guide).toHaveTextContent(/click Reload on your extensions page/i);
    expect(screen.getByRole('link', { name: 'Download ZIP' })).toHaveAttribute(
      'href',
      '/viberooms-netflix-sync.zip',
    );
    // The pairing code stays visible while reading the guide.
    expect(screen.getByLabelText('Watch night pairing code')).toHaveTextContent('ABCD-EFGH');

    fireEvent.click(screen.getByRole('tab', { name: 'Firefox' }));
    expect(screen.queryByText('Load unpacked')).not.toBeInTheDocument();
    expect(guide).toHaveTextContent('about:debugging#/runtime/this-firefox');
    expect(guide).toHaveTextContent('Load Temporary Add-on');
    expect(guide).toHaveTextContent('addons.mozilla.org');
    expect(guide).toHaveTextContent(/click Reload next to the add-on/i);

    fireEvent.click(screen.getByRole('button', { name: 'Back to pairing' }));
    expect(screen.getByRole('dialog', { name: 'Watch night' })).toBeInTheDocument();
    expect(screen.getByLabelText('Watch night pairing code')).toHaveTextContent('ABCD-EFGH');
    expect(onRequestCode).toHaveBeenCalledTimes(1);
  });

  it('formats codes for display', () => {
    expect(formatNetflixCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(formatNetflixCode('SHORT')).toBe('SHORT');
  });
});
