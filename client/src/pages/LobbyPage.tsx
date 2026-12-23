import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { PublicRoom, RoomKind } from '@viberooms/shared';
import { apiGet, apiPost } from '../lib/api';
import { getGuest, saveNickname } from '../lib/guest';
import { useLibrary } from '../lib/library';
import { DEFAULT_ROOM_KIND, ROOM_KINDS, roomKindMeta } from '../lib/roomKind';
import {
  GENRE_TAGS,
  LANGUAGE_TAGS,
  QUICK_GENRE_TAGS,
  QUICK_LANGUAGE_TAGS,
  ROOM_GENRE_PLACEHOLDER,
  ROOM_LANGUAGE_PLACEHOLDER,
  canonicalTag,
  collectRoomTags,
  normalizeTag,
  roomTagLabels,
} from '../lib/roomTags';
import { initialsFor } from '../lib/visual';
import Brand from '../components/ui/Brand';
import Dialog from '../components/ui/Dialog';
import Icon from '../components/ui/Icon';
import ThemeLamp from '../components/ui/ThemeLamp';
import Magnetic from '../components/ui/Magnetic';
import MaskReveal from '../components/ui/MaskReveal';
import SegmentedControl, { type SegmentItem } from '../components/ui/SegmentedControl';
import SiteFooter from '../components/ui/SiteFooter';
import TactileButton from '../components/ui/TactileButton';
import RoomCardSkeleton from '../components/ui/RoomCardSkeleton';
import RoomCard from '../components/RoomCard';
import IdentitySheet from '../components/IdentitySheet';
import { useDelayedLoading, useScrolled } from '../lib/hooks';
import { fetchWithWakeRetry, WAKE_HINT } from '../lib/wake';

type RoomsResponse = { rooms: PublicRoom[] };

export default function LobbyPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const library = useLibrary();
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState(() => getGuest().nickname);
  const [identityOpen, setIdentityOpen] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RoomKind>(DEFAULT_ROOM_KIND);
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showJoinLink, setShowJoinLink] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joiningRandom, setJoiningRandom] = useState(false);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('all');
  const [showAllTags, setShowAllTags] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | RoomKind>('all');
  const [sort, setSort] = useState<'people' | 'newest' | 'name'>('people');
  const scrolled = useScrolled(8);
  const skeletonVisible = useDelayedLoading(loading, 160);
  const showWakeHint = useDelayedLoading(loading, 2_500);
  const [createPulse, setCreatePulse] = useState<'error' | null>(null);
  const [joinPulse, setJoinPulse] = useState<'error' | null>(null);
  const [randomPulse, setRandomPulse] = useState<'error' | null>(null);
  const roomsRef = useRef<PublicRoom[]>([]);
  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const initialAbortRef = useRef<AbortController | null>(null);

  const loadRooms = useCallback(async (initial = false) => {
    // Periodic refreshes skip while another request is running, but an initial
    // load must always start (React StrictMode aborts and re-runs it on mount).
    if (!initial && inFlightRef.current) return;
    const token = ++requestSeqRef.current;
    inFlightRef.current = true;
    if (initial) {
      initialAbortRef.current?.abort();
      initialAbortRef.current = new AbortController();
    }
    const signal = initial ? initialAbortRef.current?.signal : undefined;
    try {
      // The first load may hit a sleeping free-tier server: retry for a
      // minute instead of flashing an error while it wakes.
      const data = await fetchWithWakeRetry(
        (attemptSignal) => apiGet<RoomsResponse>('/api/rooms', { signal: attemptSignal }),
        initial ? { signal } : { windowMs: 15_000 },
      );
      if (!mountedRef.current || token !== requestSeqRef.current) return;
      roomsRef.current = data.rooms;
      setRooms(data.rooms);
      setError(null);
    } catch (e) {
      if (!mountedRef.current || token !== requestSeqRef.current) return;
      if (roomsRef.current.length === 0) {
        setError(
          e instanceof Error && e.name === 'AbortError'
            ? 'The server is taking longer than usual to wake up. Please try again.'
            : e instanceof Error
              ? e.message
              : 'Could not load rooms',
        );
      }
    } finally {
      if (token === requestSeqRef.current) {
        inFlightRef.current = false;
        if (initial && mountedRef.current) setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadRooms(true);
    const timer = window.setInterval(() => void loadRooms(false), 10_000);
    return () => {
      mountedRef.current = false;
      initialAbortRef.current?.abort();
      window.clearInterval(timer);
    };
  }, [loadRooms]);

  function retryLoad() {
    setError(null);
    setLoading(true);
    void loadRooms(true);
  }

  // `/rooms?create=1` opens the create sheet directly (used by landing CTAs).
  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setShowCreate(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const tagSummaries = useMemo(() => collectRoomTags(rooms), [rooms]);
  const activeTag =
    tag !== 'all' && tagSummaries.some((entry) => entry.key === tag) ? tag : 'all';

  const MAX_VISIBLE_TAG_FILTERS = 8;
  const visibleTagSummaries = useMemo(() => {
    if (showAllTags || tagSummaries.length <= MAX_VISIBLE_TAG_FILTERS) return tagSummaries;
    const top = tagSummaries.slice(0, MAX_VISIBLE_TAG_FILTERS);
    if (activeTag !== 'all' && !top.some((entry) => entry.key === activeTag)) {
      const activeEntry = tagSummaries.find((entry) => entry.key === activeTag);
      if (activeEntry) return [...top, activeEntry];
    }
    return top;
  }, [showAllTags, tagSummaries, activeTag]);

  const visibleRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rooms.filter((room) => {
      if (kindFilter !== 'all' && room.kind !== kindFilter) return false;
      if (
        activeTag !== 'all' &&
        !roomTagLabels(room).some((label) => normalizeTag(label) === activeTag)
      ) {
        return false;
      }
      if (!q) return true;
      const kindLabel = roomKindMeta(room.kind);
      return `${room.name} ${kindLabel.badge} ${roomTagLabels(room).join(' ')} ${room.nowPlaying?.title ?? ''} ${room.nowPlaying?.artist ?? ''}`
        .toLowerCase()
        .includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'newest') return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (sort === 'name') return a.name.localeCompare(b.name);
      return (
        b.listenerCount - a.listenerCount || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
    });
  }, [rooms, search, activeTag, kindFilter, sort]);

  const liveCount = rooms.filter((room) => room.listenerCount > 0).length;
  const totalListeners = rooms.reduce((sum, room) => sum + room.listenerCount, 0);

  function enterRoom(roomId: string) {
    saveNickname(nickname);
    navigate(`/room/${roomId}`);
  }

  function openCreate() {
    setCreateError(null);
    setShowCreate(true);
  }

  async function createRoom(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const guest = getGuest();
      const data = await apiPost<{ room: PublicRoom }>('/api/rooms', {
        name: name.trim(),
        kind,
        genre: canonicalTag(genre) || null,
        language: canonicalTag(language) || null,
        isPublic,
        hostId: guest.id,
        hostSecret: guest.secret,
      });
      setShowCreate(false);
      setName('');
      setKind(DEFAULT_ROOM_KIND);
      setGenre('');
      setLanguage('');
      setIsPublic(true);
      enterRoom(data.room.id);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create room');
      setCreatePulse('error');
      window.setTimeout(() => setCreatePulse(null), 620);
    } finally {
      setCreating(false);
    }
  }

  function joinByCode(event: React.FormEvent) {
    event.preventDefault();
    const raw = joinCode.trim();
    if (!raw) return;
    const match = raw.match(/\/room\/([^/?#]+)/);
    const id = match?.[1] ?? raw;
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      setJoinError('That does not look like a room link or id.');
      setJoinPulse('error');
      window.setTimeout(() => setJoinPulse(null), 620);
      return;
    }
    setJoinError(null);
    setShowJoinLink(false);
    setJoinCode('');
    enterRoom(id);
  }

  async function joinRandom() {
    if (joiningRandom) return;
    setJoiningRandom(true);
    setError(null);
    try {
      const data = await apiGet<{ room: PublicRoom }>('/api/rooms/random');
      enterRoom(data.room.id);
    } catch {
      setError('No public rooms yet. Create the first one!');
      setRandomPulse('error');
      window.setTimeout(() => setRandomPulse(null), 620);
    } finally {
      setJoiningRandom(false);
    }
  }

  const kindFilterItems: SegmentItem<'all' | RoomKind>[] = [
    { id: 'all', label: 'All types' },
    ...ROOM_KINDS.map((entry) => ({
      id: entry.id,
      label: entry.filterLabel,
      icon: <Icon name={entry.icon} size={13} />,
    })),
  ];

  const tagFilterItems: SegmentItem<string>[] = [
    { id: 'all', label: 'All tags' },
    ...visibleTagSummaries.map((option) => ({ id: option.key, label: option.label })),
  ];

  return (
    <div className="vr-section-stage relative min-h-dvh overflow-x-clip text-ink">
      <div
        aria-hidden="true"
        className="vr-grain pointer-events-none absolute inset-x-0 top-0 z-0 h-[26rem] mix-blend-overlay"
      />

      <header
        className="site-header site-header--floating sticky top-0 z-40"
        data-scrolled={scrolled}
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="lobby-bar">
            <Brand to="/" />
            <nav aria-label="Lobby navigation" className="lobby-bar__nav">
              <a href="#rooms" className="lobby-bar__link" aria-current="location">
                <Icon name="door" size={13} />
                Public rooms
              </a>
              <Link to="/#how" className="lobby-bar__link">
                How it works
              </Link>
              <span className="lobby-bar__divider" aria-hidden="true" />
              <span className="lobby-bar__status">
                <span className="live-dot" aria-hidden="true" />
                {loading
                  ? showWakeHint
                    ? 'Waking server…'
                    : 'Checking rooms…'
                  : liveCount > 0
                    ? `${liveCount} live · ${totalListeners} listening`
                    : 'Quiet for now'}
              </span>
            </nav>
            <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
              <ThemeLamp />
              <button
                type="button"
                className="lobby-identity"
                onClick={() => setIdentityOpen(true)}
                aria-haspopup="dialog"
                aria-label={`In the lobby as ${nickname.trim() || 'Guest'} — edit profile`}
              >
                <span className="lobby-identity__avatar" aria-hidden="true">
                  {initialsFor(nickname.trim() || 'Guest', 2)}
                </span>
                <span className="lobby-identity__field">
                  <span className="lobby-identity__eyebrow">In the lobby as</span>
                  <span className="lobby-identity__name">{nickname.trim() || 'Guest'}</span>
                </span>
                <Icon name="settings" size={14} className="lobby-identity__gear" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pb-20 sm:pt-14">
        {/* Hero */}
        <section className="flex flex-col gap-5 sm:gap-8 lg:flex-row lg:items-end lg:justify-between">
          <MaskReveal className="max-w-2xl">
            <p className="vr-eyebrow inline-flex items-center gap-2">
              <span className="live-dot" aria-hidden="true" />
              The lobby
            </p>
            <h1 className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[0.98] tracking-[-0.035em]">
              Vibe<span className="text-accent">Rooms</span>
            </h1>
            <p className="mt-3 max-w-lg text-pretty text-[1rem] text-muted">
              Find a room that matches your vibe — or open your own and invite the group chat.
            </p>
            {!loading && rooms.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="door" size={14} /> {rooms.length} public {rooms.length === 1 ? 'room' : 'rooms'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="users" size={14} /> {totalListeners} {totalListeners === 1 ? 'person' : 'people'} in rooms · {liveCount} live
                </span>
                {library.favorites.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="star" size={13} className="text-favorite" /> {library.favorites.length} saved
                  </span>
                )}
              </p>
            )}
          </MaskReveal>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
            <Magnetic className="col-span-2 w-full sm:col-span-1 sm:w-auto">
              <TactileButton
                type="button"
                onClick={openCreate}
                className="btn btn-primary w-full justify-center px-5 py-3 sm:w-auto"
              >
                <Icon name="plus" size={16} />
                Create a room
              </TactileButton>
            </Magnetic>
            <TactileButton
              type="button"
              onClick={() => void joinRandom()}
              disabled={joiningRandom}
              pulse={randomPulse}
              className="btn btn-secondary w-full justify-center px-3 py-3 sm:w-auto sm:px-4"
            >
              <Icon name="sparkles" size={15} />
              {joiningRandom ? 'Finding a room…' : 'Join a random room'}
            </TactileButton>
            <TactileButton
              type="button"
              onClick={() => {
                setJoinError(null);
                setShowJoinLink(true);
              }}
              className="btn btn-ghost w-full justify-center px-3 py-3 sm:w-auto sm:px-4"
            >
              <Icon name="link" size={15} />
              Join with a link
            </TactileButton>
          </div>
        </section>

        {showWakeHint && !error && (
          <div
            role="status"
            className="mt-6 flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted"
          >
            <span className="live-dot" aria-hidden="true" />
            <span>{WAKE_HINT}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <span>{error}</span>
            <button type="button" onClick={retryLoad} className="btn btn-secondary btn-xs">
              Try again
            </button>
          </div>
        )}

        {/* Room list */}
        <section id="rooms" className="mt-8 scroll-mt-24 sm:mt-12">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
            <div>
              <h2 className="font-display text-[1.55rem] font-semibold tracking-tight sm:text-[1.7rem]">
                Public rooms
              </h2>
              {rooms.length > 0 && (
                <p className="mt-0.5 text-xs text-faint">
                  Showing {visibleRooms.length} of {rooms.length}
                </p>
              )}
            </div>
            {rooms.length > 0 && (
              <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:w-auto sm:flex-wrap">
                <div className="relative min-w-0">
                  <Icon
                    name="search"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search rooms or tags"
                    aria-label="Search rooms"
                    className="input w-full py-1.5 pl-9 text-sm sm:w-48 md:w-60"
                  />
                </div>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as typeof sort)}
                  aria-label="Sort rooms"
                  className="input w-auto min-w-0 py-1.5 pr-8 text-sm"
                >
                  <option value="people">Most people</option>
                  <option value="newest">Newest</option>
                  <option value="name">Name A–Z</option>
                </select>
              </div>
            )}
          </div>

          {rooms.length > 0 && (
            <div className="vr-filter-scroll mt-3 sm:mt-4">
              <SegmentedControl
                items={kindFilterItems}
                value={kindFilter}
                onChange={setKindFilter}
                ariaLabel="Filter rooms by type"
                className="vr-seg--wrap"
              />
            </div>
          )}

          {rooms.length > 0 && tagSummaries.length > 0 && (
            <div className="vr-filter-scroll mt-2.5 sm:mt-3">
              <SegmentedControl
                items={tagFilterItems}
                value={activeTag}
                onChange={(option) => setTag(option)}
                ariaLabel="Filter rooms by tag"
                className="vr-seg--wrap"
              />
              {tagSummaries.length > MAX_VISIBLE_TAG_FILTERS && (
                <button
                  type="button"
                  onClick={() => setShowAllTags((prev) => !prev)}
                  aria-expanded={showAllTags}
                  className="btn btn-ghost btn-xs"
                >
                  {showAllTags
                    ? 'Show fewer tags'
                    : `More tags (${tagSummaries.length - MAX_VISIBLE_TAG_FILTERS})`}
                </button>
              )}
            </div>
          )}

          <div className="mt-5 sm:mt-6">
            {loading ? (
              skeletonVisible ? (
                <div
                  className="vr-handoff grid gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3"
                  aria-hidden="true"
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <RoomCardSkeleton key={index} />
                  ))}
                </div>
              ) : (
                <div className="min-h-[20rem]" aria-hidden="true" />
              )
            ) : rooms.length === 0 ? (
              <div className="card-soft flex flex-col items-center gap-3 px-5 py-12 text-center sm:px-6 sm:py-16">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <Icon name="disc" size={28} />
                </span>
                <p className="font-display text-2xl font-semibold tracking-tight">No public rooms yet.</p>
                <p className="max-w-sm text-sm text-muted">
                  Be the first to open one — for music, a watch party, or both.
                </p>
                <button type="button" onClick={openCreate} className="btn btn-primary mt-1">
                  <Icon name="plus" size={16} />
                  Open the first room
                </button>
              </div>
            ) : visibleRooms.length === 0 ? (
              <div className="card-soft flex flex-col items-center gap-2 px-5 py-12 text-center sm:px-6 sm:py-14">
                <p className="font-display text-xl font-semibold tracking-tight">
                  No rooms match those filters.
                </p>
                <p className="text-sm text-muted">Try a different search or clear the filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setTag('all');
                    setKindFilter('all');
                  }}
                  className="btn btn-secondary btn-sm mt-2"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ul className="vr-handoff grid gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {visibleRooms.map((room) => (
                  <li key={room.id}>
                    <RoomCard room={room} onOpen={(next) => enterRoom(next.id)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <p className="mt-10 text-center text-xs text-faint sm:mt-14">
          New here?{' '}
          <Link to="/" className="underline decoration-line-strong underline-offset-4 hover:text-ink">
            Read how VibeRooms works
          </Link>
        </p>
      </main>

      <SiteFooter />

      {/* Identity popup */}
      <IdentitySheet
        open={identityOpen}
        onClose={() => setIdentityOpen(false)}
        nickname={nickname}
        onSave={(next) => {
          setNickname(next);
          saveNickname(next);
        }}
      />

      {/* Create room sheet */}
      <Dialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Open a room"
        subtitle="Pick what the room is for, give it a name, and add songs or videos once you step in."
      >
        <form onSubmit={createRoom} className="grid gap-4 sm:grid-cols-2">
          <fieldset className="sm:col-span-2">
            <legend className="vr-label">Room type</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {ROOM_KINDS.map((entry) => {
                const active = kind === entry.id;
                return (
                  <label
                    key={entry.id}
                    className={`relative flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 transition-colors ${
                      active
                        ? 'border-teal bg-teal-soft/70 shadow-[0_8px_20px_-14px_var(--teal)]'
                        : 'border-line bg-bg/50 hover:border-line-strong'
                    }`}
                  >
                    <input
                      type="radio"
                      name="room-kind"
                      value={entry.id}
                      checked={active}
                      onChange={() => setKind(entry.id)}
                      className="sr-only"
                    />
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <Icon
                        name={entry.icon}
                        size={15}
                        className={active ? 'text-teal' : 'text-muted'}
                      />
                      {entry.label}
                    </span>
                    <span className="text-xs leading-snug text-muted">{entry.description}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="sm:col-span-2">
            <label htmlFor="room-name" className="vr-label">
              Room name
            </label>
            <input
              id="room-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
              autoFocus
              placeholder={roomKindMeta(kind).roomPlaceholder}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="room-genre" className="vr-label">
              Genre (optional)
            </label>
            <input
              id="room-genre"
              list="room-genre-options"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              maxLength={30}
              placeholder={ROOM_GENRE_PLACEHOLDER}
              className="input"
            />
            <datalist id="room-genre-options">
              {GENRE_TAGS.map((tag) => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick genre tags">
              {QUICK_GENRE_TAGS.map((tag) => {
                const active = canonicalTag(genre) === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGenre(active ? '' : tag)}
                    className={`chip chip--button ${active ? 'chip--active' : ''}`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label htmlFor="room-language" className="vr-label">
              Language (optional)
            </label>
            <input
              id="room-language"
              list="room-language-options"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              maxLength={30}
              placeholder={ROOM_LANGUAGE_PLACEHOLDER}
              className="input"
            />
            <datalist id="room-language-options">
              {LANGUAGE_TAGS.map((tag) => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick language tags">
              {QUICK_LANGUAGE_TAGS.map((tag) => {
                const active = canonicalTag(language) === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLanguage(active ? '' : tag)}
                    className={`chip chip--button ${active ? 'chip--active' : ''}`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-line bg-bg/50 p-3.5 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              <span className="block font-medium text-ink">Public room (anyone can find and join)</span>
              <span className="mt-0.5 block text-xs text-muted">
                Uncheck for a private room — it stays hidden from the lobby and only opens by link.
              </span>
            </span>
          </label>

          {createError && (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger-soft px-3.5 py-2 text-sm text-danger sm:col-span-2">
              {createError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:col-span-2 sm:flex-row sm:justify-end">
            <TactileButton type="button" onClick={() => setShowCreate(false)} className="btn btn-ghost">
              Cancel
            </TactileButton>
            <TactileButton
              type="submit"
              disabled={creating || !name.trim()}
              pulse={createPulse}
              className="btn btn-primary"
            >
              {creating ? 'Creating…' : 'Create and open room'}
              {!creating && <Icon name="arrowRight" size={16} />}
            </TactileButton>
          </div>
        </form>
      </Dialog>

      {/* Join by link sheet */}
      <Dialog
        open={showJoinLink}
        onClose={() => setShowJoinLink(false)}
        title="Join with a link"
        subtitle="Paste a room link or the room id someone shared with you."
      >
        <form onSubmit={joinByCode} className="space-y-4">
          <div>
            <label htmlFor="join-code" className="vr-label">
              Room link or id
            </label>
            <input
              id="join-code"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste room link or id"
              className="input"
              autoFocus
            />
          </div>
          {joinError && (
            <p role="alert" className="text-sm text-danger">
              {joinError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <TactileButton type="button" onClick={() => setShowJoinLink(false)} className="btn btn-ghost">
              Cancel
            </TactileButton>
            <TactileButton
              type="submit"
              disabled={!joinCode.trim()}
              pulse={joinPulse}
              className="btn btn-primary"
            >
              Join
              <Icon name="arrowRight" size={16} />
            </TactileButton>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
