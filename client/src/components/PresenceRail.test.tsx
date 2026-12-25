import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { RoomMember } from '@viberooms/shared';
import PresenceRail from './PresenceRail';
import type { LocalMediaFlags } from '../lib/useRoomMedia';

const members: RoomMember[] = [
  { userId: 'me', nickname: 'Me', role: 'host', joinedAt: 0 },
  { userId: 'guest', nickname: 'Guest', role: 'member', joinedAt: 1 },
];

const flags: Record<string, LocalMediaFlags> = {
  me: { voice: true, camera: true, screen: false, file: false },
  guest: { voice: true, camera: false, screen: false, file: false },
};

const streams = {
  me: { voice: null, camera: null, screen: null, file: null },
  guest: { voice: null, camera: null, screen: null, file: null },
};

describe('PresenceRail', () => {
  it('renders camera tiles and mic chips outside the stage', () => {
    render(
      <PresenceRail
        members={members}
        currentUserId="me"
        activeFlags={flags}
        streams={streams}
        onToggleHidden={vi.fn()}
      />,
    );
    expect(screen.getByRole('region', { name: 'People on camera and mic' })).toBeInTheDocument();
    expect(screen.getByText('1 on camera · 1 on mic')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByTitle('Guest is on mic')).toBeInTheDocument();
  });

  it('collapses to a slim show bar when hidden', () => {
    const onToggleHidden = vi.fn();
    render(
      <PresenceRail
        members={members}
        currentUserId="me"
        activeFlags={flags}
        streams={streams}
        hidden
        onToggleHidden={onToggleHidden}
      />,
    );
    expect(screen.queryByRole('region', { name: 'People on camera and mic' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show cameras and mics' }));
    expect(onToggleHidden).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when nobody is on camera or mic', () => {
    const { container } = render(
      <PresenceRail
        members={members}
        currentUserId="me"
        activeFlags={{}}
        streams={streams}
        onToggleHidden={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
