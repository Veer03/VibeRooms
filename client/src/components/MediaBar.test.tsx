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
  it('keeps cameras and screen share hidden in public rooms', () => {
    renderBar({
      isPrivate: false,
      permissions: { voice: false, camera: true, screen: true },
    });
    expect(screen.getByRole('button', { name: /Voice is off/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /camera/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /screen/i })).not.toBeInTheDocument();
    expect(screen.getByText('Voice is off')).toBeInTheDocument();
  });

  it('disables toggles the host has not allowed', () => {
    renderBar({ isPrivate: true, permissions: { voice: false, camera: false, screen: false } });
    expect(screen.getByRole('button', { name: /Voice is off/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Cameras are off/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Screen share is off/i })).toBeDisabled();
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

  it('offers a tap-to-hear prompt when autoplay blocks remote audio', () => {
    const props = renderBar({ audioBlocked: true });
    fireEvent.click(screen.getByRole('button', { name: /Enable room audio/i }));
    expect(props.onResumeAudio).toHaveBeenCalledTimes(1);
  });

  it('renders an inline variant without the voice-off hint text', () => {
    renderBar({
      variant: 'inline',
      isPrivate: true,
      permissions: { voice: false, camera: false, screen: false },
    });
    expect(screen.getByRole('group', { name: 'Voice and media controls' })).toHaveClass(
      'media-inline',
    );
    expect(screen.queryByText('Voice is off')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voice is off/i })).toBeDisabled();
  });
});
