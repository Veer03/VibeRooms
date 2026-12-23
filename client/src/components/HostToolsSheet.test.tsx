import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import HostToolsSheet from './HostToolsSheet';
import type { RoomSettings } from '@viberooms/shared';

const settings: RoomSettings = {
  whoCanAdd: 'everyone',
  slowModeSeconds: 0,
  matureFilter: false,
  maxSongsPerUser: 3,
  skipThreshold: 0.5,
  voiceAccess: 'off',
  cameraAccess: 'off',
  screenShareAccess: 'host',
};

function renderSheet(isHost: boolean, onDeleteRoom = vi.fn()) {
  render(
    <HostToolsSheet
      open
      onClose={() => {}}
      isHost={isHost}
      isPrivate
      settings={settings}
      onUpdateSettings={() => {}}
      onMuteAll={() => {}}
      hasActiveVoice={false}
      reports={[]}
      onDismissReport={() => {}}
      bans={[]}
      onUnban={() => {}}
      onDeleteRoom={onDeleteRoom}
    />,
  );
  return onDeleteRoom;
}

describe('HostToolsSheet', () => {
  it('shows the long-press danger zone only to the host', () => {
    renderSheet(true);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Danger zone');
    expect(screen.getByRole('button', { name: /Hold to delete room/i })).toBeInTheDocument();
  });

  it('hides the delete action from moderators who are not the host', () => {
    renderSheet(false);
    expect(screen.queryByText('Danger zone')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hold to delete room/i })).not.toBeInTheDocument();
  });

  it('calls onDeleteRoom after the hold completes', () => {
    vi.useFakeTimers();
    const onDeleteRoom = renderSheet(true);
    const button = screen.getByRole('button', { name: /Hold to delete room/i });
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
    vi.advanceTimersByTime(1200);
    expect(onDeleteRoom).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
