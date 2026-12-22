import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { PublicRoom } from '@viberooms/shared';
import {
  AnimatePresence,
  motion,
  useMotionValue,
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
import Magnetic from '../components/ui/Magnetic';
import MaskReveal from '../components/ui/MaskReveal';
import ScrollThread from '../components/ui/ScrollThread';
import SiteFooter from '../components/ui/SiteFooter';
import TactileButton from '../components/ui/TactileButton';
import RoomCardSkeleton from '../components/ui/RoomCardSkeleton';
import RoomCard from '../components/RoomCard';
import NicknameSheet from '../components/NicknameSheet';
import {
  HeadphonesArt,
  HeroPhonesArt,
  HeroPlayDiscArt,
  RoomPulseArt,
  ScreenArt,
  VinylArt,
} from '../components/landing/LandingArt';
import { apiGet } from '../lib/api';
import { getGuest, saveNickname } from '../lib/guest';
import { useDelayedLoading, useScrolled } from '../lib/hooks';
import { fetchWithWakeRetry, WAKE_HINT } from '../lib/wake';

type RoomsResponse = { rooms: PublicRoom[] };

const CHAPTERS = [
  {
    kicker: '01 — One pick',
    title: 'It starts with one link.',
    body: 'Paste a YouTube link or search YouTube, Audius, and Jamendo. Everyone hears it together.',
    aside: 'YouTube · Audius · Jamendo',
  },
  {
    kicker: '02 — In sync',
    title: 'Same second, every screen.',
    body: 'One shared clock. Pause for all. Skip by vote.',
    aside: 'Shared clock · vote-to-skip',
  },
  {
    kicker: '03 — Movie night',
    title: 'Tonight can be movie night.',
    body: 'Music videos, films, trailers — with chat and queue right beside the stage.',
    aside: 'Music · video · theater',
  },
  {
    kicker: '04 — The people',
    title: 'Friends or friendly strangers.',
    body: 'Open a public room or share a private link. Chat, react, vote, and save favourites.',
    aside: 'Chat · reactions · queue · library',
  },
];

const USE_CASES = [
  {
    icon: 'music' as const,
    tag: 'Friends',
    title: 'The group chat, in sync',
    body: 'Queue favourites and hang out while they play.',
  },
  {
    icon: 'star' as const,
    tag: 'Couples',
    title: 'Date night, two cities',
    body: 'Same film or album, lights dimmed, together apart.',
  },
  {
    icon: 'users' as const,
    tag: 'Strangers',
    title: 'Wander in, belong',
    body: 'Join a room for a genre, language, or mood.',
  },
  {
    icon: 'theater' as const,
    tag: 'Reviewers',
    title: 'Watch, react, discuss',
    body: 'Host a club, pause to talk, save the good ones.',
  },
];

const STEPS = [
  {
    title: 'Open a room',
    body: 'Name it, pick a vibe, choose public or private.',
  },
  {
    title: 'Add a song or video',
    body: 'Search or paste a link — it starts playing in sync.',
  },
  {
    title: 'Share the link',
    body: 'Invite friends or let the lobby wander in.',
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
  const scrolled = useScrolled(8);
  const skeletonVisible = useDelayedLoading(roomsLoading, 180);
  const showWakeHint = useDelayedLoading(roomsLoading, 2_500);
  const heroRef = useRef<HTMLElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const parallaxX = useSpring(pointerX, { stiffness: 70, damping: 18, mass: 0.7 });
  const parallaxY = useSpring(pointerY, { stiffness: 70, damping: 18, mass: 0.7 });

  function onHeroPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (reduced || event.pointerType === 'touch') return;
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx * 28);
    pointerY.set(ny * 20);
  }

  function onHeroPointerLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const controller = new AbortController();

    async function load(initial = false) {
      if (inFlight) return;
      inFlight = true;
      try {
        // A sleeping free-tier server can take ~45s to answer the first load,
        // so keep retrying quietly instead of showing an error right away.
        const data = await fetchWithWakeRetry(
          (attemptSignal) => apiGet<RoomsResponse>('/api/rooms', { signal: attemptSignal }),
          initial ? { signal: controller.signal } : { windowMs: 15_000 },
        );
        if (cancelled) return;
        setRooms(data.rooms);
        setRoomsError(false);
      } catch {
        if (!cancelled) setRoomsError(true);
      } finally {
        inFlight = false;
        if (!cancelled && initial) setRoomsLoading(false);
      }
    }

    void load(true);
    const timer = window.setInterval(() => void load(false), 15_000);
    return () => {
      cancelled = true;
      controller.abort();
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
    <div className="relative min-h-dvh overflow-x-clip text-ink">
      <a
        href="#story"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-[var(--btn-bg)] focus:px-4 focus:py-2 focus:text-[var(--btn-ink)]"
      >
        Skip to the story
      </a>

      {/* Top navigation */}
      <header
        className="site-header sticky top-0 z-40"
        data-scrolled={scrolled}
      >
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
            <TactileButton
              type="button"
              onClick={() => openEntry('/rooms')}
              className="btn btn-secondary btn-sm hidden sm:inline-flex"
            >
              Browse rooms
            </TactileButton>
            <TactileButton type="button" onClick={() => openEntry('/rooms')} className="btn btn-primary btn-sm">
              Enter
              <Icon name="arrowRight" size={15} />
            </TactileButton>
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section
          ref={heroRef}
          onPointerMove={onHeroPointerMove}
          onPointerLeave={onHeroPointerLeave}
          className="relative isolate overflow-hidden"
        >
          <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 pb-14 pt-12 text-center sm:px-6 sm:pb-20 sm:pt-16">
            <MaskReveal>
              <p className="vr-eyebrow inline-flex items-center gap-2">
                <EqBars playing className="text-live" />
                Listen &amp; watch together
              </p>
            </MaskReveal>

            <div className="relative mt-5 w-full">
              <MaskReveal delay={0.08} y={28} className="relative z-10">
                <h1 className="text-balance font-display text-[clamp(2.8rem,8.4vw,6.6rem)] font-semibold leading-[0.92] tracking-[-0.045em]">
                  The same moment,
                  <span className="block italic text-accent">played together.</span>
                </h1>
              </MaskReveal>

              {/* Headphone band and cups sit behind the headline so every word reads cleanly */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center"
              >
                <motion.div
                  initial={reduced ? false : { y: -48, opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 68, damping: 14, delay: 0.12 }}
                  style={{ x: parallaxX, y: parallaxY }}
                  className="relative w-[min(72vw,17rem)] sm:w-[min(44vw,22rem)]"
                >
                  <span className="vr-hero-art__halo absolute inset-[10%] rounded-full" />
                  <div className="vr-hero-art vr-hero-art--phones relative">
                    <HeroPhonesArt className="h-auto w-full" />
                  </div>
                </motion.div>
              </div>

              {/* Play disc stays in front of the center words for the layered 3D feel */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              >
                <motion.div
                  initial={reduced ? false : { y: -48, opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 68, damping: 14, delay: 0.12 }}
                  style={{ x: parallaxX, y: parallaxY }}
                  className="relative w-[min(72vw,17rem)] sm:w-[min(44vw,22rem)]"
                >
                  <div className="vr-hero-art vr-hero-art--disc relative">
                    <HeroPlayDiscArt className="h-auto w-full" />
                  </div>
                </motion.div>
              </div>

              {/* Two floating room pills */}
              <motion.div
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.5 }}
                className="pointer-events-none absolute left-2 top-[10%] z-30 hidden -rotate-6 md:block xl:-left-[8%]"
              >
                <div className="vr-float flex items-center gap-2 rounded-2xl border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-teal text-[0.62rem] font-bold text-[var(--on-teal)]">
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
                className="pointer-events-none absolute right-2 top-[58%] z-30 hidden rotate-3 md:block xl:-right-[8%]"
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
            </div>

            <MaskReveal delay={0.18} className="relative z-30">
              <p className="mx-auto mt-8 max-w-lg text-pretty text-[1.05rem] leading-relaxed text-muted">
                Music and watch parties in one shared room. No account — just pick a name.
              </p>
            </MaskReveal>
            <MaskReveal delay={0.26} className="relative z-30">
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Magnetic>
                  <TactileButton
                    type="button"
                    onClick={() => openEntry('/rooms?create=1')}
                    className="btn btn-primary px-6 py-3.5 text-[0.95rem] shadow-[0_14px_30px_-14px_var(--btn-bg)]"
                  >
                    Start a room
                    <Icon name="arrowRight" size={17} />
                  </TactileButton>
                </Magnetic>
                <a href="#rooms" className="btn btn-secondary px-5 py-3.5 text-[0.95rem]">
                  <span className="live-dot" aria-hidden="true" />
                  See who&apos;s live
                </a>
              </div>
            </MaskReveal>
            <MaskReveal delay={0.34} className="relative z-30">
              <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[0.78rem] text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={13} /> No account
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={13} /> Works on your phone
                </span>
              </p>
            </MaskReveal>
          </div>

          <div className="mx-auto flex max-w-6xl items-center justify-center pb-8">
            <ScrollThread />
          </div>
        </section>

        {/* Scroll-driven story */}
        <section id="story" aria-label="How VibeRooms feels" className="vr-section-stage relative">
          {reduced ? (
            <StaticStory />
          ) : (
            <PinnedStory />
          )}
        </section>

        {/* Use cases */}
        <section
          id="together"
          className="vr-section-stage mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-28"
        >
          <MaskReveal className="max-w-2xl">
            <p className="vr-eyebrow">For every kind of together</p>
            <h2 className="mt-3 text-balance text-[clamp(2rem,4.2vw,3.1rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
              However you hang out, there&apos;s a seat for you.
            </h2>
          </MaskReveal>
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
        <section id="rooms" className="vr-section-stage relative">
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <MaskReveal className="max-w-xl">
                <p className="vr-eyebrow inline-flex items-center gap-2">
                  <span className="live-dot" aria-hidden="true" />
                  Live right now
                </p>
                <h2 className="mt-3 text-balance text-[clamp(2rem,4vw,2.9rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
                  Pull up a chair.
                </h2>
                <p className="mt-3 text-muted">
                  Open to anyone. Step in, say hi — or open your own.
                </p>
              </MaskReveal>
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

            {showWakeHint && (
              <p role="status" className="mt-6 inline-flex items-center gap-2 text-sm text-muted">
                <span className="live-dot" aria-hidden="true" />
                {WAKE_HINT}
              </p>
            )}

            <div className="mt-9">
              {roomsLoading ? (
                skeletonVisible ? (
                  <div className="vr-handoff grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                    {Array.from({ length: 3 }, (_, index) => (
                      <RoomCardSkeleton key={index} />
                    ))}
                  </div>
                ) : (
                  <div className="min-h-[19rem]" aria-hidden="true" />
                )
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
                <div className="vr-handoff grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {liveRooms.map((room) => (
                    <RoomCard key={room.id} room={room} onOpen={openRoom} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how"
          className="vr-section-stage mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-28"
        >
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
            <div>
              <MaskReveal>
                <p className="vr-eyebrow">How it works</p>
                <h2 className="mt-3 text-balance text-[clamp(2rem,4vw,2.9rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
                  Three small steps to a full room.
                </h2>
                <p className="mt-4 max-w-md text-muted">
                  No sign-up, no downloads. Just a link.
                </p>
              </MaskReveal>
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
        <section className="px-4 pb-16 pt-16 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="vr-cta-card vr-section-stage relative mx-auto w-full max-w-6xl overflow-hidden rounded-[2rem] px-6 py-14 text-center sm:px-12 sm:py-20">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_90%_at_50%_0%,var(--accent-soft),transparent_65%),radial-gradient(45%_60%_at_88%_100%,var(--pink-soft),transparent_70%)]"
            />
            <MaskReveal className="relative">
              <p className="vr-eyebrow inline-flex items-center gap-2">
                <Icon name="sparkles" size={14} /> The room is warm
              </p>
              <h2 className="mx-auto mt-4 max-w-2xl text-balance font-display text-[clamp(2.2rem,5vw,3.8rem)] font-semibold leading-[1] tracking-[-0.035em]">
                Somebody should be playing <em className="italic text-accent">your</em> favourite.
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-muted">
                Pick a name, open a room, send the link.
              </p>
            </MaskReveal>
            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
              <Magnetic>
                <TactileButton
                  type="button"
                  onClick={() => openEntry('/rooms?create=1')}
                  className="btn btn-primary px-6 py-3.5 text-[0.95rem]"
                >
                  Start a room
                  <Icon name="arrowRight" size={17} />
                </TactileButton>
              </Magnetic>
              <Link to="/rooms" className="btn btn-secondary px-5 py-3.5 text-[0.95rem]">
                Browse live rooms
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />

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
