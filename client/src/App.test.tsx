import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { apiUrl } from './lib/api';

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('/api/rooms')) {
        return {
          ok: true,
          json: async () => ({
            rooms: [
              {
                id: 'room-1',
                name: 'Punjabi Night',
                slug: 'punjabi-night',
                genre: 'Punjabi',
                language: 'Hindi',
                isPublic: true,
                maxMembers: 50,
                createdAt: new Date().toISOString(),
                listenerCount: 2,
              },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ ok: true, service: 'viberooms-server', time: new Date().toISOString() }),
      };
    }),
  );
}

describe('apiUrl', () => {
  it('joins base and path cleanly', () => {
    expect(apiUrl('/health')).toMatch(/\/health$/);
    expect(apiUrl('health')).toBe(apiUrl('/health'));
  });
});

describe('App landing page', () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch();
  });

  it('renders the landing story and live rooms, then enters through the nickname sheet', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/same song/i);
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Punjabi Night/ })).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /Start a room/i })[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const input = screen.getByLabelText('Your nickname');
    fireEvent.change(input, { target: { value: 'Aman' } });
    fireEvent.click(screen.getByRole('button', { name: /Step inside/i }));

    // After saving the nickname we land in the lobby with the create sheet open.
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Open a room'));
    expect(screen.getAllByRole('heading')[0]).toHaveTextContent('VibeRooms');
    const stored = JSON.parse(localStorage.getItem('viberooms.guest') ?? '{}');
    expect(stored.nickname).toBe('Aman');
  });
});

describe('App lobby', () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch();
  });

  it('renders the lobby and lists public rooms', async () => {
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('VibeRooms');
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());
    expect(screen.getByText(/2 listeners/)).toBeInTheDocument();
  });

  it('shows the empty state when there are no rooms', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ rooms: [] }) })),
    );
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('No public rooms yet.')).toBeInTheDocument());
  });

  it('renders a 404 page for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/nope']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText('404')).toBeInTheDocument();
  });

  it('filters and sorts the room list', async () => {
    const room = (overrides: Record<string, unknown>) => ({
      slug: null,
      genre: null,
      language: null,
      isPublic: true,
      maxMembers: 50,
      createdAt: new Date().toISOString(),
      listenerCount: 1,
      ...overrides,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          rooms: [
            room({ id: 'r1', name: 'Punjabi Night', genre: 'Punjabi', listenerCount: 1 }),
            room({ id: 'r2', name: 'Lo-fi Lounge', genre: 'Lo-fi', listenerCount: 9 }),
          ],
        }),
      })),
    );
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());
    // Default sort puts the busiest room first.
    const names = screen.getAllByRole('button').map((button) => button.textContent ?? '');
    expect(names.findIndex((text) => text.includes('Lo-fi Lounge'))).toBeLessThan(
      names.findIndex((text) => text.includes('Punjabi Night')),
    );

    fireEvent.change(screen.getByLabelText('Search rooms'), { target: { value: 'lo-fi' } });
    await waitFor(() => expect(screen.queryByText('Punjabi Night')).not.toBeInTheDocument());
    expect(screen.getByText('Lo-fi Lounge')).toBeInTheDocument();

    // Tag pills filter by genre/language.
    fireEvent.change(screen.getByLabelText('Search rooms'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Punjabi' }));
    await waitFor(() => expect(screen.queryByText('Lo-fi Lounge')).not.toBeInTheDocument());
    expect(screen.getByText('Punjabi Night')).toBeInTheDocument();
  });
});
