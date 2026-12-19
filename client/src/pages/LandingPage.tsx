import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { PublicRoom } from '@viberooms/shared';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import Brand from '../components/ui/Brand';
import Icon from '../components/ui/Icon';
import ThemeLamp from '../components/ui/ThemeLamp';
import EqBars from '../components/ui/EqBars';
import RoomCard from '../components/RoomCard';
import NicknameSheet from '../components/NicknameSheet';
import {
  HeadphonesArt,
  RoomPulseArt,
  ScreenArt,
  VinylArt,
} from '../components/landing/LandingArt';
import { apiGet } from '../lib/api';
import { getGuest, saveNickname } from '../lib/guest';

type RoomsResponse = { rooms: PublicRoom[] };

const CHAPTERS = [
  {
    kicker: '01 — Put something on',
    title: 'It starts with one pick.',
    body: "Paste a YouTube link or search across YouTube, Audius and Jamendo. Drop a song or video in the room and everyone experiences it together — no '3, 2, 1, play' in the group chat.",
    aside: 'Songs & videos from YouTube, Audius, and Jamendo',
  },
  {
    kicker: '02 — Nobody drifts out of sync',
    title: 'Same second, every screen.',
    body: 'The room keeps everyone locked to one shared clock. Pause means pause for all. Skipping is a vote. Buffering, tab switches and time zones sort themselves out.',
    aside: 'Shared clock · vote-to-skip · host controls',
  },
  {
    kicker: '03 — Watch together, not alone',
    title: 'Tonight can be movie night.',
    body: 'Bring a music video, a concert film, a trailer, or a full watch party. The stage resizes for music, video, or theater mode — while the chat, reactions and queue stay right beside it.',
    aside: 'Music · video · theater mode',
  },
  {
    kicker: '04 — The room is the people',
    title: 'Friends, couples, or friendly strangers.',
    body: 'Open a public room and let the world wander in, or send a private link to the group chat. Vote on what plays next, react in real time, and keep the songs and videos you love in your library.',
    aside: 'Chat · reactions · up next queue · your library',
  },
];

const USE_CASES = [
  {
    icon: 'music' as const,
    tag: 'Friends',
    title: 'The group chat, finally in sync',
    body: 'Stop trading links nobody presses play on at the same time. Open a room, queue a few favourites, and hang out while it plays.',
  },
  {
    icon: 'star' as const,
    tag: 'Couples',
    title: 'Date night from two cities',
    body: 'Pick a playlist, dim the lights with the lamp, and watch the same film or listen to the same album — together, even when you are apart.',
  },
  {
    icon: 'users' as const,
    tag: 'Strangers',
    title: 'Wander into a room and belong',
    body: 'Join a public room about a genre, a language, or a mood. React with the room, follow its taste, and leave when the vibe does.',
  },
  {
    icon: 'theater' as const,
    tag: 'Reviewers',
    title: 'Watch, react, then talk about it',
    body: 'Host a listening club or film review. Pause to talk, skip the misses, and keep the good ones saved to your library for next time.',
  },
];

const STEPS = [
  {
    title: 'Open a room',
    body: 'Give it a name and pick a vibe — listening, watch party, or both. Public for anyone to find, or private for just your people.',
  },
  {
    title: 'Add what you love',
    body: 'Search or paste a link to a song or video. The first thing you add starts playing for everyone in sync.',
  },
  {
    title: 'Share the link',
    body: 'Send it to friends or let strangers join from the lobby. Chat, react, vote, and find a new favourite.',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [nickname, setNickname] = useState(() => getGuest().nickname);
  const [entryOpen, setEntryOpen] = useState(false);
  const [pending, setPending] = useState('/rooms');
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await apiGet<RoomsResponse>('/api/rooms');
        if (cancelled) return;
        setRooms(data.rooms);
        setRoomsError(false);
      } catch {
        if (!cancelled) setRoomsError(true);
      } finally {
        if (!cancelled) setRoomsLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  function openEntry(target: string) {
    setNickname(getGuest().nickname);
    setPending(target);
    setEntryOpen(true);
  }

  function enter(nicknameValue: string) {
    saveNickname(nicknameValue);
    setEntryOpen(false);
    navigate(pending);
  }

  function openRoom(room: PublicRoom) {
    saveNickname(getGuest().nickname);
    navigate(`/room/${room.id}`);
  }

  const liveRooms = [...rooms]
    .sort((a, b) => b.listenerCount - a.listenerCount || Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 6);

  return (
    <div className="min-h-dvh overflow-x-clip bg-bg text-ink">
      <a
        href="#story"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-[var(--btn-bg)] focus:px-4 focus:py-2 focus:text-[var(--btn-ink)]"
      >
        Skip to the story
      </a>

      {/* Top navigation */}
      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6"
        >
          <Brand to="/" />
          <div className="hidden items-center gap-1 text-sm text-muted md:flex">
            <a href="#story" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-2 hover:text-ink">
              The idea
            </a>
            <a href="#rooms" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-2 hover:text-ink">
              Live rooms
            </a>
            <a href="#how" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-2 hover:text-ink">
              How it works
            </a>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeLamp />
            <button type="button" onClick={() => openEntry('/rooms')} className="btn btn-secondary btn-sm hidden sm:inline-flex">
              Browse rooms
            </button>
            <button type="button" onClick={() => openEntry('/rooms')} className="btn btn-primary btn-sm">
              Enter
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_75%_15%,var(--accent-soft),transparent_65%),radial-gradient(55%_50%_at_10%_85%,var(--live-soft),transparent_60%)]"
          />
          <div
            aria-hidden="true"
            className="vr-grain pointer-events-none absolute inset-0 -z-10 mix-blend-overlay"
          />
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 sm:pb-24 sm:pt-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8">
            <div className="relative z-10 max-w-xl">
              <motion.p
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="vr-eyebrow inline-flex items-center gap-2"
              >
                <EqBars playing className="text-live" />
                Listen &amp; watch together
              </motion.p>
              <motion.h1
                initial={reduced ? false : { opacity: 0, y: 22 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.06, ease: [0.2, 0.8, 0.2, 1] }}
                className="mt-5 text-balance font-display text-[clamp(2.6rem,6.2vw,4.6rem)] font-semibold leading-[0.98] tracking-[-0.035em]"
              >
                A room where the
                <span className="relative mx-2 inline-block italic text-accent">
                  same moment
                  <svg
                    viewBox="0 0 220 14"
                    fill="none"
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-0 h-3 w-full text-accent/70"
                    preserveAspectRatio="none"
                  >
                    <path d="M4 9C45 3 100 2 216 6" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                  </svg>
                </span>
                plays for everyone.
              </motion.h1>
              <motion.p
                initial={reduced ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.16, ease: 'easeOut' }}
                className="mt-6 max-w-lg text-pretty text-[1.05rem] leading-relaxed text-muted"
              >
                VibeRooms is a shared living room for music and watch parties. Step in with
                friends or friendly strangers, queue songs and videos, chat, react — and share
                every beat and scene at the same moment.
              </motion.p>
              <motion.div
                initial={reduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.24, ease: 'easeOut' }}
                className="mt-8 flex flex-wrap items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => openEntry('/rooms?create=1')}
                  className="btn btn-primary px-6 py-3.5 text-[0.95rem] shadow-[0_14px_30px_-14px_var(--accent)]"
                >
                  Start a room
                  <Icon name="arrowRight" size={17} />
                </button>
                <a href="#rooms" className="btn btn-secondary px-5 py-3.5 text-[0.95rem]">
                  <span className="live-dot" aria-hidden="true" />
                  See who&apos;s live
                </a>
              </motion.div>
              <motion.p
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.36 }}
                className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.78rem] text-faint"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={13} /> No account needed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={13} /> Just pick a nickname
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={13} /> Works on your phone
                </span>
              </motion.p>
            </div>

            {/* Hanging headphones */}
            <div className="relative mx-auto flex w-full max-w-md items-start justify-center lg:max-w-none">
              <div className="relative flex w-full items-start justify-center pt-1">
                <motion.div
                  initial={reduced ? false : { y: -60, opacity: 0, rotate: -4 }}
                  animate={{ opacity: 1, y: 0, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 70, damping: 13, delay: 0.1 }}
                  className="relative w-[min(78%,19rem)]"
                  style={{ transformOrigin: '50% 0%' }}
                >
                  <div
                    className="origin-top"
                    style={{ animation: reduced ? undefined : 'vr-sway 7s ease-in-out infinite' }}
                  >
                    <HeadphonesArt className="h-auto w-full drop-shadow-[0_28px_36px_rgba(0,0,0,0.28)]" />
                  </div>
                </motion.div>

                <motion.div
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5, duration: 0.5 }}
                  className="absolute left-0 top-[18%] hidden -rotate-6 sm:block"
                >
                  <div className="vr-float flex items-center gap-2 rounded-2xl border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-[hsl(160_40%_34%)] text-[0.62rem] font-bold text-white">
                      B
                    </span>
                    <span>
                      <span className="font-semibold">Bela</span>{' '}
                      <span className="text-muted">queued a pick</span>
                    </span>
                  </div>
                </motion.div>
                <motion.div
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.66, duration: 0.5 }}
                  className="absolute right-0 top-[42%] hidden rotate-3 sm:block"
                >
                  <div
                    className="vr-float flex items-center gap-2 rounded-2xl border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur"
                    style={{ animationDelay: '-2.8s' }}
                  >
                    <span className="live-dot" aria-hidden="true" />
                    <span className="font-semibold">6 here</span>
                    <span className="text-muted">right now</span>
                  </div>
                </motion.div>
                <motion.div
                  initial={reduced ? false : { opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.8, duration: 0.45, type: 'spring', stiffness: 180, damping: 18 }}
                  className="absolute bottom-[4%] right-[6%] hidden sm:block"
                >
                  <div className="vr-float flex items-center gap-2 rounded-2xl border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur" style={{ animationDelay: '-4.2s' }}>
                    <span className="text-base">🎉</span>
                    <span className="text-muted">
                      <span className="font-semibold text-ink">12</span> reacted
                    </span>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>

          <div className="mx-auto flex max-w-6xl items-center justify-center pb-10">
            <a
              href="#story"
              className="group inline-flex flex-col items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-faint transition-colors hover:text-ink"
            >
              Scroll — see how it feels
              <span className="grid h-8 w-5 place-items-start rounded-full border border-line-strong pt-1.5">
                <span className="mx-auto h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
              </span>
            </a>
          </div>
        </section>

        {/* Scroll-driven story */}
        <section id="story" aria-label="How VibeRooms feels" className="relative border-y border-line bg-surface/40">
          {reduced ? (
            <StaticStory />
          ) : (
            <PinnedStory />
          )}
        </section>

        {/* Use cases */}
        <section id="together" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="max-w-2xl">
            <p className="vr-eyebrow">Built for every kind of together</p>
            <h2 className="mt-3 text-balance text-[clamp(2rem,4.2vw,3.1rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
              However you hang out, there&apos;s a seat for you.
            </h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((item, index) => (
              <motion.article
                key={item.tag}
                initial={reduced ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.5, delay: index * 0.06, ease: [0.2, 0.8, 0.2, 1] }}
                className="card lift group relative overflow-hidden p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Icon name={item.icon} size={20} />
                  </span>
                  <span className="chip">{item.tag}</span>
                </div>
                <h3 className="mt-5 font-display text-[1.3rem] font-semibold leading-snug tracking-tight">
                  {item.title}
                </h3>
                <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">{item.body}</p>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-10 -right-10 h-28 w-28 rounded-full bg-accent-soft opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
                />
              </motion.article>
            ))}
          </div>
        </section>

        {/* Live rooms shelf */}
        <section id="rooms" className="relative border-y border-line bg-surface/50">
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-xl">
                <p className="vr-eyebrow inline-flex items-center gap-2">
                  <span className="live-dot" aria-hidden="true" />
                  Live right now
                </p>
                <h2 className="mt-3 text-balance text-[clamp(2rem,4vw,2.9rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
                  Pull up a chair.
                </h2>
                <p className="mt-3 text-muted">
                  These rooms are open to anyone. See what&apos;s playing, step in, and say hi —
                  or open your own and see who wanders in.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link to="/rooms" className="btn btn-secondary btn-sm">
                  Open the lobby
                </Link>
                <Link to="/rooms?create=1" className="btn btn-primary btn-sm">
                  <Icon name="plus" size={15} />
                  New room
                </Link>
              </div>
            </div>

            <div className="mt-9">
              {roomsLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div key={index} className="card p-3">
                      <div className="skeleton aspect-[16/10] w-full" />
                      <div className="skeleton mt-4 h-5 w-2/3" />
                      <div className="skeleton mt-2 h-3.5 w-1/2" />
                      <div className="skeleton mt-4 h-5 w-24 rounded-full" />
                    </div>
                  ))}
                </div>
              ) : roomsError && liveRooms.length === 0 ? (
                <div className="card-soft flex flex-col items-center gap-2 px-6 py-12 text-center">
                  <p className="font-display text-xl font-semibold">The lobby is taking a breather.</p>
                  <p className="max-w-sm text-sm text-muted">
                    We couldn&apos;t reach the rooms service just now. You can still try the lobby.
                  </p>
                  <Link to="/rooms" className="btn btn-secondary btn-sm mt-2">
                    Try the lobby
                  </Link>
                </div>
              ) : liveRooms.length === 0 ? (
                <div className="card-soft relative flex flex-col items-center gap-3 overflow-hidden px-6 py-14 text-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,var(--accent-soft),transparent_70%)]"
                  />
                  <span className="relative grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
                    <Icon name="disc" size={28} />
                  </span>
                  <h3 className="relative font-display text-2xl font-semibold tracking-tight">
                    It&apos;s quiet in here… for now.
                  </h3>
                  <p className="relative max-w-md text-sm text-muted">
                    No public rooms are open yet. Be the first: start a room, add the first song or
                    video, and let people wander in.
                  </p>
                  <Link to="/rooms?create=1" className="btn btn-primary relative mt-1">
                    <Icon name="plus" size={16} />
                    Open the first room
                  </Link>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {liveRooms.map((room) => (
                    <RoomCard key={room.id} room={room} onOpen={openRoom} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
            <div>
              <p className="vr-eyebrow">How it works</p>
              <h2 className="mt-3 text-balance text-[clamp(2rem,4vw,2.9rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
                Three small steps to a full room.
              </h2>
              <p className="mt-4 max-w-md text-muted">
                No sign-up, no downloads, no playlists to migrate. VibeRooms meets you where
                you already listen — and makes it shared.
              </p>
              <div className="mt-8 hidden max-w-xs sm:block">
                <RoomPulseArt className="h-56" />
              </div>
            </div>
            <ol className="relative space-y-3">
              {STEPS.map((step, index) => (
                <motion.li
                  key={step.title}
                  initial={reduced ? false : { opacity: 0, x: 22 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: '-50px' }}
                  transition={{ duration: 0.5, delay: index * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
                  className="card flex items-start gap-4 p-5 sm:p-6"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-strong font-display text-lg font-semibold text-accent">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-display text-[1.35rem] font-semibold tracking-tight">{step.title}</h3>
                    <p className="mt-1 text-[0.9rem] leading-relaxed text-muted">{step.body}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="px-4 pb-16 sm:px-6 sm:pb-24">
          <div className="relative mx-auto w-full max-w-6xl overflow-hidden rounded-[2rem] border border-line bg-surface px-6 py-14 text-center shadow-[var(--shadow)] sm:px-12 sm:py-20">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_90%_at_50%_0%,var(--accent-soft),transparent_65%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border border-dashed border-line-strong/60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 -left-16 h-72 w-72 rounded-full border border-dashed border-line-strong/50"
            />
            <p className="vr-eyebrow relative inline-flex items-center gap-2">
              <Icon name="sparkles" size={14} /> The room is warm
            </p>
            <h2 className="relative mx-auto mt-4 max-w-2xl text-balance font-display text-[clamp(2.2rem,5vw,3.8rem)] font-semibold leading-[1] tracking-[-0.035em]">
              Somebody should be playing <em className="italic text-accent">your</em> favourite.
            </h2>
            <p className="relative mx-auto mt-4 max-w-lg text-muted">
              Pick a name, open a room, and send the link. It takes about a minute to feel like
              everyone is in the same room.
            </p>
            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => openEntry('/rooms?create=1')}
                className="btn btn-primary px-6 py-3.5 text-[0.95rem]"
              >
                Start a room
                <Icon name="arrowRight" size={17} />
              </button>
              <Link to="/rooms" className="btn btn-secondary px-5 py-3.5 text-[0.95rem]">
                Browse live rooms
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
          <div className="max-w-sm">
            <Brand to="/" />
            <p className="mt-3 text-sm text-muted">
              A shared room for music and watch parties. Guest-first, browser-based, and best
              enjoyed with other people.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
            <a href="#story" className="hover:text-ink">The idea</a>
            <a href="#rooms" className="hover:text-ink">Live rooms</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <Link to="/rooms" className="hover:text-ink">Lobby</Link>
            <ThemeLamp />
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 border-t border-line px-4 py-5 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} VibeRooms. Built for watching and listening together.</p>
          <p>Music &amp; video stay on their original sources.</p>
        </div>
      </footer>

      <NicknameSheet
        open={entryOpen}
        onClose={() => setEntryOpen(false)}
        initialNickname={nickname}
        onEnter={enter}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pinned scroll story (desktop + motion-friendly)                     */
/* ------------------------------------------------------------------ */

function PinnedStory() {
  const ref = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState(0);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end end'],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.4 });

  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const next = Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(value * CHAPTERS.length + 0.04)));
    setChapter((prev) => (prev === next ? prev : next));
  });

  // Art transitions (4 chapters): each piece fades/rotates in as its chapter arrives.
  const artOpacity = [
    useTransform(smooth, [0, 0.2, 0.235], [1, 1, 0]),
    useTransform(smooth, [0.215, 0.265, 0.47, 0.5], [0, 1, 1, 0]),
    useTransform(smooth, [0.465, 0.515, 0.72, 0.75], [0, 1, 1, 0]),
    useTransform(smooth, [0.715, 0.765, 1], [0, 1, 1]),
  ];
  const artScale = [
    useTransform(smooth, [0, 0.22], [1, 0.72]),
    useTransform(smooth, [0.215, 0.285, 0.5], [0.7, 1, 0.82]),
    useTransform(smooth, [0.465, 0.535, 0.75], [0.7, 1, 0.82]),
    useTransform(smooth, [0.715, 0.785, 1], [0.7, 1, 1]),
  ];
  const artRotate = [
    useTransform(smooth, [0, 0.22], [0, -8]),
    useTransform(smooth, [0.215, 0.31, 0.5], [8, 0, -6]),
    useTransform(smooth, [0.465, 0.56, 0.75], [8, 0, -6]),
    useTransform(smooth, [0.715, 0.81, 1], [8, 0, 0]),
  ];
  const artY = [
    useTransform(smooth, [0, 0.22], [0, 40]),
    useTransform(smooth, [0.215, 0.285, 0.5], [46, 0, -30]),
    useTransform(smooth, [0.465, 0.535, 0.75], [46, 0, -30]),
    useTransform(smooth, [0.715, 0.785, 1], [46, 0, 0]),
  ];

  const progressWidth = useTransform(smooth, [0, 1], ['0%', '100%']);

  const arts = [
    <HeadphonesArt key="phones" className="h-auto w-[80%] max-w-[22rem] drop-shadow-[0_30px_40px_rgba(0,0,0,0.3)]" />,
    <VinylArt key="vinyl" className="h-auto w-[92%] max-w-[26rem] drop-shadow-[0_30px_40px_rgba(0,0,0,0.35)]" />,
    <ScreenArt key="screen" className="w-full max-w-[30rem]" />,
    <RoomPulseArt key="pulse" className="h-72 w-full max-w-[26rem] sm:h-80" />,
  ];

  return (
    <div ref={ref} className="relative h-[420vh]">
      <div className="sticky top-0 flex h-dvh flex-col overflow-hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 pb-24 pt-16 sm:px-6 sm:pb-20 sm:pt-20">
          <div className="grid w-full items-center gap-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-14">
            {/* Copy */}
            <div className="relative order-2 min-h-[15rem] lg:order-1 lg:min-h-[19rem]">
              <div className="mb-6 flex items-center gap-2">
                {CHAPTERS.map((item, index) => (
                  <button
                    key={item.kicker}
                    type="button"
                    aria-label={`Chapter ${index + 1}: ${item.title}`}
                    aria-current={chapter === index ? 'step' : undefined}
                    onClick={() => {
                      const el = ref.current;
                      if (!el) return;
                      const top = el.offsetTop + (el.offsetHeight - window.innerHeight) * ((index + 0.5) / CHAPTERS.length);
                      window.scrollTo({ top, behavior: 'smooth' });
                    }}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      chapter === index ? 'w-8 bg-accent' : 'w-3.5 bg-line-strong hover:bg-ink-muted'
                    }`}
                  />
                ))}
                <span className="ml-2 font-mono text-[0.68rem] text-faint">
                  {String(chapter + 1).padStart(2, '0')} / {String(CHAPTERS.length).padStart(2, '0')}
                </span>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={chapter}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.34, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  <p className="vr-eyebrow text-accent">{CHAPTERS[chapter]!.kicker}</p>
                  <h2 className="mt-3 text-balance font-display text-[clamp(2rem,4.4vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
                    {CHAPTERS[chapter]!.title}
                  </h2>
                  <p className="mt-4 max-w-md text-pretty text-[0.98rem] leading-relaxed text-muted">
                    {CHAPTERS[chapter]!.body}
                  </p>
                  <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.74rem] font-medium text-muted">
                    <Icon name="sparkles" size={13} className="text-accent" />
                    {CHAPTERS[chapter]!.aside}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Morphing art */}
            <div className="relative order-1 flex h-[38vh] items-center justify-center sm:h-[46vh] lg:order-2 lg:h-[62vh]">
              <div
                aria-hidden="true"
                className="absolute h-[70%] w-[70%] rounded-full bg-[radial-gradient(circle,var(--accent-soft),transparent_68%)] blur-2xl"
              />
              <div
                aria-hidden="true"
                className="absolute h-[78%] w-[78%] rounded-full border border-dashed border-line-strong/50"
              />
              {arts.map((art, index) => (
                <motion.div
                  key={index}
                  aria-hidden={chapter !== index}
                  className="absolute inset-0 flex items-center justify-center"
                  style={{
                    opacity: artOpacity[index],
                    scale: artScale[index],
                    rotate: artRotate[index],
                    y: artY[index],
                  }}
                >
                  {art}
                </motion.div>
              ))}
            </div>
          </div>
        </div>

        {/* Progress rail */}
        <div className="absolute inset-x-0 bottom-0">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-5 sm:px-6">
            <span className="vr-eyebrow">Keep scrolling</span>
            <div className="ml-6 h-[3px] flex-1 overflow-hidden rounded-full bg-line">
              <motion.div className="h-full rounded-full bg-accent" style={{ width: progressWidth }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reduced-motion static chapters                                       */
/* ------------------------------------------------------------------ */

function StaticStory() {
  const arts = [
    <HeadphonesArt key="phones" className="h-auto w-44" />,
    <VinylArt key="vinyl" className="h-auto w-52" />,
    <ScreenArt key="screen" className="w-full max-w-md" />,
    <RoomPulseArt key="pulse" className="h-60 w-full max-w-sm" />,
  ];
  return (
    <div className="mx-auto w-full max-w-6xl space-y-14 px-4 py-16 sm:px-6 sm:py-20">
      {CHAPTERS.map((chapter, index) => (
        <div key={chapter.kicker} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
          <div className={index % 2 === 1 ? 'lg:order-2' : ''}>
            <p className="vr-eyebrow text-accent">{chapter.kicker}</p>
            <h2 className="mt-3 text-balance font-display text-[clamp(1.9rem,4vw,2.8rem)] font-semibold leading-[1.04] tracking-[-0.03em]">
              {chapter.title}
            </h2>
            <p className="mt-4 max-w-md text-muted">{chapter.body}</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.74rem] font-medium text-muted">
              <Icon name="sparkles" size={13} className="text-accent" />
              {chapter.aside}
            </p>
          </div>
          <div className="flex items-center justify-center">{arts[index]}</div>
        </div>
      ))}
    </div>
  );
}
