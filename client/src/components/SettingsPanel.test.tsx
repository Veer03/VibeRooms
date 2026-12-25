import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import SettingsPanel from './SettingsPanel';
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

describe('SettingsPanel media controls', () => {
  it('locks cameras and screen share in public rooms', () => {
    render(<SettingsPanel settings={settings} onUpdate={() => {}} isPrivate={false} />);
    expect(screen.getByLabelText('Voice chat')).toHaveValue('off');
    expect(screen.queryByLabelText('Cameras')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Screen share')).not.toBeInTheDocument();
    expect(screen.getByText(/locked off in public rooms/i)).toBeInTheDocument();
  });

  it('lets the host change voice, camera, and screen policies in private rooms', () => {
    const onUpdate = vi.fn();
    render(<SettingsPanel settings={settings} onUpdate={onUpdate} isPrivate />);

    fireEvent.change(screen.getByLabelText('Voice chat'), { target: { value: 'everyone' } });
    expect(onUpdate).toHaveBeenLastCalledWith({ voiceAccess: 'everyone' });

    fireEvent.change(screen.getByLabelText('Cameras'), { target: { value: 'everyone' } });
    expect(onUpdate).toHaveBeenLastCalledWith({ cameraAccess: 'everyone' });

    fireEvent.change(screen.getByLabelText('Screen share'), { target: { value: 'off' } });
    expect(onUpdate).toHaveBeenLastCalledWith({ screenShareAccess: 'off' });
  });

  it('shows mute all only when someone is speaking', () => {
    const onMuteAll = vi.fn();
    const { rerender } = render(
      <SettingsPanel
        settings={settings}
        onUpdate={() => {}}
        isPrivate
        onMuteAll={onMuteAll}
        hasActiveVoice={false}
      />,
    );
    expect(screen.queryByRole('button', { name: /Mute all mics/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Mute everyone')).not.toBeInTheDocument();

    rerender(
      <SettingsPanel
        settings={settings}
        onUpdate={() => {}}
        isPrivate
        onMuteAll={onMuteAll}
        hasActiveVoice
      />,
    );
    const button = screen.getByRole('button', { name: /Mute all mics/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onMuteAll).toHaveBeenCalledTimes(1);
  });
});
