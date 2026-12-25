import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import MediaBar from './MediaBar';
import type { MediaPermissions } from '@viberooms/shared';
import type { LocalMediaFlags } from '../lib/useRoomMedia';

const off: LocalMediaFlags = { voice: false, camera: false, screen: false, file: false };

function renderBar(overrides: Partial<Parameters<typeof MediaBar>[0]> = {}) {
  const props: Parameters<typeof MediaBar>[0] = {
    local: off,
    permissions: { voice: false, camera: false, screen: false },
    busy: null,
    audioBlocked: false,
    isPrivate: false,
    isHost: false,
    anyVoiceActive: false,
    onToggleVoice: vi.fn(),
    onToggleCamera: vi.fn(),
    onToggleScreen: vi.fn(),
    onResumeAudio: vi.fn(),
    onMuteAll: vi.fn(),
    ...overrides,
  };
  render(<MediaBar {...props} />);
  return props;
}

const allAllowed: MediaPermissions = { voice: true, camera: true, screen: true };

describe('MediaBar', () => {
  it('renders nothing when no control can do anything', () => {
    renderBar({
      isPrivate: false,
      permissions: { voice: false, camera: true, screen: true },
    });
    expect(
      screen.queryByRole('group', { name: 'Voice and media controls' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('also stays hidden in a private room when every media policy is off', () => {
    renderBar({ isPrivate: true, permissions: { voice: false, camera: false, screen: false } });
    expect(
      screen.queryByRole('group', { name: 'Voice and media controls' }),
    ).not.toBeInTheDocument();
  });

  it('shows only allowed toggles and explains when voice is off', () => {
    renderBar({
      isPrivate: true,
      permissions: { voice: false, camera: true, screen: false },
    });
    expect(screen.queryByRole('button', { name: /microphone/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Turn your camera on/i })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /screen/i })).not.toBeInTheDocument();
    expect(screen.getByText('Voice is off')).toBeInTheDocument();
  });

  it('toggles voice, camera, and screen share when allowed', () => {
    const props = renderBar({ isPrivate: true, permissions: allAllowed });
    fireEvent.click(screen.getByRole('button', { name: /Turn your microphone on/i }));
    fireEvent.click(screen.getByRole('button', { name: /Turn your camera on/i }));
    fireEvent.click(screen.getByRole('button', { name: /Share your screen/i }));
    expect(props.onToggleVoice).toHaveBeenCalledTimes(1);
    expect(props.onToggleCamera).toHaveBeenCalledTimes(1);
    expect(props.onToggleScreen).toHaveBeenCalledTimes(1);
  });

  it('shows active states and lets the host mute all active mics', () => {
    const props = renderBar({
      isPrivate: true,
      isHost: true,
      permissions: allAllowed,
      local: { voice: true, camera: true, screen: true, file: false },
      anyVoiceActive: true,
    });
    expect(screen.getByRole('button', { name: /Turn your microphone off/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Stop sharing your screen/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /Mute all/i }));
    expect(props.onMuteAll).toHaveBeenCalledTimes(1);
  });

  it('keeps the host mute-all action even when no local toggles are allowed', () => {
    renderBar({ isPrivate: true, isHost: true, anyVoiceActive: true });
    expect(screen.getByRole('button', { name: /Mute all/i })).toBeEnabled();
  });

  it('offers a tap-to-hear prompt when autoplay blocks remote audio', () => {
    const props = renderBar({ audioBlocked: true });
    fireEvent.click(screen.getByRole('button', { name: /Enable room audio/i }));
    expect(props.onResumeAudio).toHaveBeenCalledTimes(1);
  });

  it('renders an inline variant without the voice-off hint or dead toggles', () => {
    renderBar({
      variant: 'inline',
      isPrivate: true,
      permissions: { voice: false, camera: true, screen: false },
    });
    const group = screen.getByRole('group', { name: 'Voice and media controls' });
    expect(group).toHaveClass('media-inline');
    expect(screen.queryByText('Voice is off')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /microphone/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Turn your camera on/i })).toBeInTheDocument();
  });
});
