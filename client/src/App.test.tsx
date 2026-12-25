import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getLoveNote } from './lib/loveNote';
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
                kind: 'mix',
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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/same moment/i);
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Punjabi Night/ })).toBeInTheDocument());
    expect(screen.queryByText(/Bela queued a pick/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/6 here right now/i)).not.toBeInTheDocument();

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

  it('shows the live-rooms empty state when no rooms are open', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/api/rooms')) {
          return { ok: true, json: async () => ({ rooms: [] }) };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      }),
    );
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/It's quiet in here/)).toBeInTheDocument();
    expect(screen.getByText(/No public rooms are open yet/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the first room/i })).toBeInTheDocument();
    expect(screen.queryByText(/Bela queued a pick/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/6 here right now/i)).not.toBeInTheDocument();
  });

  it('pings /health on load to wake a sleeping server', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, json: async () => ({ rooms: [] }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/health'))).toBe(true),
    );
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
    expect(screen.getByText(/2 here/)).toBeInTheDocument();
    expect(screen.getByText('Music + video', { selector: 'span' })).toBeInTheDocument();
  });

  it('opens the identity popup from the lobby pill and saves a new nickname', async () => {
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());

    const pill = screen.getByRole('button', { name: /In the lobby as/i });
    expect(pill).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(pill);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Your corner');
    expect(within(dialog).getByRole('button', { name: /Cream paper/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /After hours/i })).toBeInTheDocument();

    const input = within(dialog).getByLabelText('Your nickname');
    fireEvent.change(input, { target: { value: 'Riya' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Save changes/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /In the lobby as Riya/i })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem('viberooms.guest') ?? '{}');
    expect(stored.nickname).toBe('Riya');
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
      kind: 'listen',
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
            room({
              id: 'r2',
              name: 'Lo-fi Lounge',
              kind: 'watch',
              genre: 'Lo-fi',
              listenerCount: 9,
            }),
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
    // Kind badges are shown on cards and in the search index.
    expect(screen.getByText('Listening room')).toBeInTheDocument();
    expect(screen.getByText('Watch party')).toBeInTheDocument();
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

    // Type chips filter by room kind.
    fireEvent.click(screen.getByRole('button', { name: 'All tags' }));
    const kindGroup = screen.getByRole('group', { name: 'Filter rooms by type' });
    fireEvent.click(within(kindGroup).getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(screen.queryByText('Punjabi Night')).not.toBeInTheDocument());
    expect(screen.getByText('Lo-fi Lounge')).toBeInTheDocument();

    // Clearing filters in the empty state resets kind, tag, and search.
    fireEvent.click(within(kindGroup).getByRole('button', { name: 'Listening' }));
    await waitFor(() => expect(screen.queryByText('Lo-fi Lounge')).not.toBeInTheDocument());
    expect(screen.getByText('Punjabi Night')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search rooms'), { target: { value: 'zzz' } });
    await waitFor(() => expect(screen.getByText('No rooms match those filters.')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.getByText('Lo-fi Lounge')).toBeInTheDocument());
    expect(screen.getByText('Punjabi Night')).toBeInTheDocument();
    expect(screen.getByLabelText('Search rooms')).toHaveValue('');
    expect(within(kindGroup).getByRole('button', { name: 'All types' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('creates a watch room with the selected kind and listens for video mode', async () => {
    const room = (overrides: Record<string, unknown>) => ({
      slug: null,
      kind: 'watch',
      genre: null,
      language: null,
      isPublic: true,
      maxMembers: 50,
      createdAt: new Date().toISOString(),
      listenerCount: 1,
      ...overrides,
    });
    const fetchMock = vi.fn(async (_input: string | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        // Fail after the payload is captured so the test stays in the lobby.
        return { ok: false, status: 500, json: async () => ({ error: 'nope' }) };
      }
      return {
        ok: true,
        json: async () => ({
          rooms: [room({ id: 'r1', name: 'Punjabi Night', kind: 'listen' })],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Create a room' }));
    const dialog = screen.getByRole('dialog');
    const watchRadio = within(dialog).getByRole('radio', { name: /Watch/ });
    fireEvent.click(watchRadio);
    expect(watchRadio).toBeChecked();
    // The name placeholder follows the selected room type.
    expect(within(dialog).getByPlaceholderText('Friday movie night')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Room name'), {
      target: { value: 'Friday Movie Night' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create and open room/ }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('nope'));

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(postCall).toBeTruthy();
    const payload = JSON.parse(String(postCall![1]!.body)) as Record<string, unknown>;
    expect(payload.name).toBe('Friday Movie Night');
    expect(payload.kind).toBe('watch');
  });

  it('shows curated and custom tags canonically, with overflow tags behind a toggle', async () => {
    const room = (overrides: Record<string, unknown>) => ({
      slug: null,
      kind: 'listen',
      genre: null,
      language: null,
      isPublic: true,
      maxMembers: 50,
      createdAt: new Date().toISOString(),
      listenerCount: 1,
      ...overrides,
    });
    const rooms = [
      room({ id: 'r1', name: 'Punjabi Night', genre: 'punjabi', language: 'eng' }),
      room({ id: 'r2', name: 'Pop Party', genre: 'english pop', language: 'english' }),
      ...Array.from({ length: 7 }, (_, index) =>
        room({
          id: `extra-${index}`,
          name: `Extra ${index}`,
          genre: `Zeta Tag ${index}`,
          listenerCount: 2,
        }),
      ),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ rooms }),
      })),
    );
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());
    // Stored variants render as canonical labels on cards.
    expect(screen.getByRole('button', { name: /Join Punjabi Night/ })).toHaveTextContent(
      'Punjabi · English',
    );
    const tagGroup = screen.getByRole('group', { name: 'Filter rooms by tag' });
    expect(within(tagGroup).getByRole('button', { name: 'English' })).toBeInTheDocument();
    expect(within(tagGroup).getByRole('button', { name: 'English Pop' })).toBeInTheDocument();
    expect(within(tagGroup).queryByRole('button', { name: 'eng' })).not.toBeInTheDocument();

    // Filtering by a merged tag matches both rooms that used different spellings.
    fireEvent.click(within(tagGroup).getByRole('button', { name: 'English' }));
    await waitFor(() => expect(screen.queryByText('Extra 0')).not.toBeInTheDocument());
    expect(screen.getByText('Punjabi Night')).toBeInTheDocument();
    expect(screen.getByText('Pop Party')).toBeInTheDocument();

    // Overflow tags are hidden until the toggle is used.
    const moreButton = screen.getByRole('button', { name: /More tags \(\d+\)/ });
    expect(within(tagGroup).queryByRole('button', { name: 'Zeta Tag 6' })).not.toBeInTheDocument();
    fireEvent.click(moreButton);
    expect(within(tagGroup).getByRole('button', { name: 'Zeta Tag 6' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show fewer tags' })).toBeInTheDocument();
  });

  it('offers English and Punjabi quick tags and submits canonical values', async () => {
    const fetchMock = vi.fn(async (_input: string | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return { ok: false, status: 500, json: async () => ({ error: 'nope' }) };
      }
      return { ok: true, json: async () => ({ rooms: [] }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('No public rooms yet.')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Create a room' }));
    const dialog = screen.getByRole('dialog');

    const genreGroup = within(dialog).getByRole('group', { name: 'Quick genre tags' });
    expect(within(genreGroup).getByRole('button', { name: 'English Pop' })).toBeInTheDocument();
    expect(within(genreGroup).getByRole('button', { name: 'Punjabi' })).toBeInTheDocument();
    const languageGroup = within(dialog).getByRole('group', { name: 'Quick language tags' });
    expect(within(languageGroup).getByRole('button', { name: 'English' })).toBeInTheDocument();
    expect(within(languageGroup).getByRole('button', { name: 'Punjabi' })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Room name'), {
      target: { value: 'Friday Night' },
    });
    fireEvent.click(within(genreGroup).getByRole('button', { name: 'English Pop' }));
    fireEvent.change(within(dialog).getByLabelText('Language (optional)'), {
      target: { value: 'eng' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create and open room/ }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('nope'));

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(postCall).toBeTruthy();
    const payload = JSON.parse(String(postCall![1]!.body)) as Record<string, unknown>;
    expect(payload.genre).toBe('English Pop');
    expect(payload.language).toBe('English');
  });
});

describe('App legal pages', () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch();
  });

  it.each([
    ['/privacy', 'Privacy & Storage'],
    ['/terms', 'Terms of Use'],
    ['/guidelines', 'Community Guidelines'],
    ['/cookies', 'Cookies & Storage'],
    ['/copyright', 'Copyright & Content Removal'],
    ['/contact', 'Contact'],
  ])('renders %s with the shared footer and unduplicated legal links', (path, title) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(/This is a template.*not legal advice/i)).toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('heading', { name: 'Explore' })).toBeInTheDocument();
    expect(within(footer).getByRole('heading', { name: 'Legal' })).toBeInTheDocument();
    expect(within(footer).getByRole('heading', { name: 'Community' })).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Contact' })).toBeInTheDocument();
    expect(within(footer).getAllByRole('link', { name: 'Community Guidelines' })).toHaveLength(1);
    expect(within(footer).getAllByRole('link', { name: 'Cookies & Storage' })).toHaveLength(1);
    expect(within(footer).queryByText(/plain-language templates/i)).not.toBeInTheDocument();
  });

  it('navigates between legal pages from the footer', () => {
    render(
      <MemoryRouter initialEntries={['/privacy']}>
        <App />
      </MemoryRouter>,
    );

    const footer = screen.getByRole('contentinfo');
    fireEvent.click(within(footer).getByRole('link', { name: 'Terms of Use' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeInTheDocument();
    const legalNav = screen.getByRole('navigation', { name: 'Legal pages' });
    expect(within(legalNav).getByRole('link', { name: 'Terms of Use' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('keeps the footer on the redesigned 404 page', () => {
    render(
      <MemoryRouter initialEntries={['/missing-room']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to rooms' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });
});

describe('App hidden love note', () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch();
  });

  function renderApp() {
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
  }

  function tapCtrlShift() {
    fireEvent.keyDown(window, { key: 'Control', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'Shift', ctrlKey: true, shiftKey: true });
    fireEvent.keyUp(window, { key: 'Shift' });
    fireEvent.keyUp(window, { key: 'Control' });
  }

  function typeWord(target: Window | Element = window, word = 'dumd') {
    for (const char of word) fireEvent.keyDown(target, { key: char });
  }

  it('opens the love note after Ctrl+Shift then dumd and closes with Escape', async () => {
    renderApp();
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    tapCtrlShift();
    typeWord();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const note = getLoveNote();
    expect(within(dialog).getByRole('heading', { name: note.title })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(note.message[0]!);
    expect(dialog).not.toHaveTextContent(note.signature);
    expect(dialog.querySelector('.love-note-signature')).toBeNull();
    expect(dialog.querySelector('.love-note-seal')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe('');
  });

  it('opens while Ctrl+Shift is held and closes from the button', async () => {
    renderApp();
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());

    fireEvent.keyDown(window, { key: 'Control', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'Shift', ctrlKey: true, shiftKey: true });
    for (const char of 'dumd') {
      fireEvent.keyDown(window, { key: char, ctrlKey: true, shiftKey: true });
    }
    fireEvent.keyUp(window, { key: 'Shift' });
    fireEvent.keyUp(window, { key: 'Control' });

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close love note' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('gives the first open a full flourish and calms the next one down', async () => {
    renderApp();
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());

    tapCtrlShift();
    typeWord();
    const first = screen.getByRole('dialog');
    expect(first).toHaveAttribute('data-tier', 'fresh');
    expect(document.querySelectorAll('.love-note-heart')).toHaveLength(10);
    expect(document.querySelectorAll('.love-note-star')).toHaveLength(8);
    expect(first.querySelector('.love-note-burst')).toBeNull();

    fireEvent.click(within(first).getByRole('button', { name: 'Close love note' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    tapCtrlShift();
    typeWord();
    const second = screen.getByRole('dialog');
    await waitFor(() => expect(second).toHaveAttribute('data-tier', 'familiar'));
    expect(document.querySelectorAll('.love-note-heart')).toHaveLength(6);
    expect(document.querySelectorAll('.love-note-star')).toHaveLength(5);
    expect(second.querySelector('.love-note-burst')).toBeNull();
  });

  it('ignores the sequence while typing in an editable field or after a wrong word', async () => {
    renderApp();
    await waitFor(() => expect(screen.getByText('Punjabi Night')).toBeInTheDocument());
    const search = screen.getByLabelText('Search rooms');

    fireEvent.keyDown(search, { key: 'Control', ctrlKey: true });
    fireEvent.keyDown(search, { key: 'Shift', ctrlKey: true, shiftKey: true });
    fireEvent.keyUp(search, { key: 'Shift' });
    fireEvent.keyUp(search, { key: 'Control' });
    typeWord(search);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    tapCtrlShift();
    typeWord(window, 'dump');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // A wrong letter restarts the word; retyping it reveals the note.
    typeWord(window, 'dumd');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('App feedback', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function stubFeedbackFetch(feedbackStatus: number) {
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rest/v1/feedback')) {
        return {
          ok: feedbackStatus >= 200 && feedbackStatus < 300,
          status: feedbackStatus,
          headers: { get: () => null },
          json: async () => ({}),
        };
      }
      if (url.includes('/api/rooms') && init?.method !== 'POST') {
        return { ok: true, status: 200, json: async () => ({ rooms: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('opens from the footer, validates, and inserts straight into Supabase with a toast', async () => {
    const fetchMock = stubFeedbackFetch(201);
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('No public rooms yet.')).toBeInTheDocument());

    const footer = screen.getByRole('contentinfo');
    fireEvent.click(within(footer).getByRole('button', { name: 'Send feedback' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Feedback & bug report');
    expect(within(dialog).queryByText(/Include room ID/i)).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Feature' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Send feedback/i }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/at least 10 characters/i),
    );
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/rest/v1/feedback')),
    ).toBe(false);

    fireEvent.change(within(dialog).getByLabelText('Message'), {
      target: { value: 'The queue skipped my favorite song twice.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Send feedback/i }));

    await waitFor(() =>
      expect(screen.getByText('Thanks — your feedback was sent.')).toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const call = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/rest/v1/feedback'),
    );
    expect(call).toBeTruthy();
    const [url, init] = call as [string, RequestInit];
    expect(url).toMatch(/\/rest\/v1\/feedback$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Prefer).toBe('return=minimal');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.category).toBe('feature');
    expect(body.message).toBe('The queue skipped my favorite song twice.');
    expect(body.user_id).toBeNull();
    expect(body.room_id).toBeNull();
    expect(body.current_track).toBeNull();
    expect(String(body.session_id).length).toBeGreaterThanOrEqual(8);
    expect(localStorage.getItem('viberooms.feedback.last')).toBeTruthy();
  });

  it('shows an error toast and keeps the form open when Supabase rejects the insert', async () => {
    stubFeedbackFetch(503);
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('No public rooms yet.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Message'), {
      target: { value: 'Playback stopped after I switched tabs.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Send feedback/i }));

    await waitFor(() =>
      expect(screen.getAllByText(/feedback service is taking a break/i).length).toBeGreaterThanOrEqual(1),
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByText(/feedback service is taking a break/i).length).toBeGreaterThan(1);
    expect(localStorage.getItem('viberooms.feedback.last')).toBeNull();
  });

  it('opens community feedback from the footer and lists shared notes from the public view', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('/rest/v1/feedback_feed')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => [
            {
              id: 'feed-1',
              category: 'feature',
              message: 'Please add a sleep timer for rooms.',
              current_track: 'Artist — Track',
              created_at: '2026-01-02T03:04:05Z',
            },
          ],
        };
      }
      if (url.includes('/api/rooms')) {
        return { ok: true, status: 200, json: async () => ({ rooms: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/rooms']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('No public rooms yet.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Community feedback' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Community feedback');
    await waitFor(() =>
      expect(within(dialog).getByText('Please add a sleep timer for rooms.')).toBeInTheDocument(),
    );
    expect(within(dialog).getByText('Feature')).toBeInTheDocument();
    expect(within(dialog).getByText('Artist — Track')).toBeInTheDocument();

    const feedCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/rest/v1/feedback_feed'),
    );
    expect(feedCall).toBeTruthy();
    const url = String(feedCall![0]);
    expect(url).toContain('select=id,category,message,current_track,created_at');
    expect(url).not.toContain('session_id');
    expect(url).not.toContain('user_id');
    expect(url).not.toContain('room_id');

    // The modal's share action swaps to the submission form.
    fireEvent.click(within(dialog).getByRole('button', { name: /Share feedback/i }));
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent('Feedback & bug report'),
    );
  });
});
