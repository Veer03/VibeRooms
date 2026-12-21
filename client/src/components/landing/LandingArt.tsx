import { BrandMark } from '../ui/Brand';
import Icon from '../ui/Icon';

export function HeadphonesArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 280 360" fill="none" className={className} aria-hidden="true">
      {/* ceiling hook + cable */}
      <circle cx="140" cy="12" r="5" fill="var(--line-strong)" />
      <path d="M140 16v66" stroke="var(--line-strong)" strokeWidth="4" strokeLinecap="round" />
      {/* headband */}
      <path
        d="M56 192C56 58 224 58 224 192"
        stroke="var(--ink)"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d="M80 166C92 112 188 112 200 166"
        stroke="var(--surface-2)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* top clamp */}
      <rect x="124" y="68" width="32" height="26" rx="11" fill="var(--line-strong)" />
      <rect x="133" y="74" width="14" height="14" rx="6" fill="var(--ink)" opacity="0.25" />

      {/* left cup */}
      <rect x="24" y="176" width="62" height="94" rx="29" fill="var(--accent)" />
      <rect x="38" y="190" width="34" height="66" rx="17" fill="var(--bg)" opacity="0.32" />
      <path d="M38 200c6-6 22-6 30 0" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" opacity="0.35" />
      {/* right cup */}
      <rect x="194" y="176" width="62" height="94" rx="29" fill="var(--accent)" />
      <rect x="208" y="190" width="34" height="66" rx="17" fill="var(--bg)" opacity="0.32" />
      <path d="M212 200c6-6 22-6 30 0" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" opacity="0.35" />

      {/* dangling cord + plug */}
      <path
        d="M56 270c0 32 42 34 32 68"
        stroke="var(--ink-muted)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <rect x="78" y="332" width="18" height="20" rx="6" fill="var(--ink-muted)" />
      <rect x="83" y="350" width="8" height="8" rx="2.5" fill="var(--ink-muted)" />
    </svg>
  );
}

/** Headphone band and cups — layered behind the headline so words stay readable. */
export function HeroPhonesArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 310" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="vr-hero-cup-l" x1="8" y1="176" x2="106" y2="302" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--rose)" />
        </linearGradient>
        <linearGradient id="vr-hero-cup-r" x1="254" y1="176" x2="352" y2="302" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--rose)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>

      {/* headband */}
      <path
        d="M48 216C48 62 312 62 312 216"
        stroke="var(--teal)"
        strokeWidth="26"
        strokeLinecap="round"
      />
      <path
        d="M74 196C86 108 274 108 286 196"
        stroke="var(--surface-2)"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.85"
      />
      <rect x="156" y="74" width="48" height="34" rx="15" fill="var(--line-strong)" />
      <rect x="169" y="84" width="22" height="14" rx="7" fill="var(--ink)" opacity="0.22" />

      {/* left cup */}
      <rect x="8" y="176" width="98" height="126" rx="46" fill="url(#vr-hero-cup-l)" />
      <rect x="30" y="198" width="54" height="82" rx="27" fill="var(--bg)" opacity="0.26" />
      <path d="M39 214c10-9 27-9 37 0" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" opacity="0.3" />

      {/* right cup */}
      <rect x="254" y="176" width="98" height="126" rx="46" fill="url(#vr-hero-cup-r)" />
      <rect x="276" y="198" width="54" height="82" rx="27" fill="var(--bg)" opacity="0.26" />
      <path d="M285 214c10-9 27-9 37 0" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" opacity="0.3" />
    </svg>
  );
}

/** Center play disc — layered in front of the headline's middle words. */
export function HeroPlayDiscArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 310" fill="none" className={className} aria-hidden="true">
      <circle cx="180" cy="196" r="54" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="2.5" />
      <circle cx="180" cy="196" r="45" fill="var(--btn-bg)" />
      <g className="vr-hero-art__spin">
        <circle
          cx="180"
          cy="196"
          r="37"
          stroke="var(--btn-ink)"
          strokeWidth="2"
          strokeDasharray="3.5 9.5"
          opacity="0.45"
        />
      </g>
      <path d="M171 180l24 16-24 16v-32z" fill="var(--btn-ink)" />
    </svg>
  );
}

export function VinylArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 320" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="vr-vinyl-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="vr-vinyl-body" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#2b2925" />
          <stop offset="0.55" stopColor="#171614" />
          <stop offset="1" stopColor="#0d0d0c" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="160" r="148" fill="url(#vr-vinyl-body)" stroke="var(--line-strong)" strokeWidth="1.5" />
      {[132, 120, 108, 96, 84, 72].map((radius) => (
        <circle
          key={radius}
          cx="160"
          cy="160"
          r={radius}
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="1.4"
        />
      ))}
      <circle cx="160" cy="160" r="147" fill="url(#vr-vinyl-sheen)" />
      <circle cx="160" cy="160" r="56" fill="var(--accent)" />
      <circle
        cx="160"
        cy="160"
        r="48"
        stroke="rgba(0,0,0,0.22)"
        strokeWidth="1.5"
        strokeDasharray="3 4"
      />
      <text
        x="160"
        y="153"
        textAnchor="middle"
        fontFamily="'Fraunces Variable', Georgia, serif"
        fontSize="17"
        fontWeight="600"
        fill="var(--on-accent)"
        letterSpacing="-0.3"
      >
        viberooms
      </text>
      <text
        x="160"
        y="168"
        textAnchor="middle"
        fontFamily="'DM Sans Variable', sans-serif"
        fontSize="7"
        fontWeight="700"
        letterSpacing="2"
        fill="var(--on-accent)"
        opacity="0.8"
      >
        SIDE A · TOGETHER
      </text>
      <circle cx="160" cy="160" r="6.5" fill="var(--bg)" />
    </svg>
  );
}

export function ScreenArt({ className = '' }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <div className="relative aspect-video w-full overflow-hidden rounded-[1.4rem] border border-line-strong bg-[#0c0e0b] shadow-2xl">
        <div className="absolute inset-0 bg-[radial-gradient(120%_100%_at_20%_0%,var(--accent-soft),transparent_55%),linear-gradient(135deg,#1d2119,#0c0e0b_65%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent" />
        <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-white/90 backdrop-blur">
          <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
          Watching together
        </div>
        <div className="absolute inset-0 grid place-items-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-[#f4f0e3] text-[#1b1f16] shadow-xl">
            <Icon name="play" size={26} className="translate-x-[1px]" />
          </span>
        </div>
        <div className="absolute inset-x-4 bottom-3.5 flex items-center gap-2.5">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
            <span className="block h-full w-[42%] rounded-full bg-[var(--accent)]" />
          </span>
          <span className="font-mono text-[0.62rem] text-white/70">1:04 / 2:31</span>
        </div>
      </div>
      <span className="absolute -right-3 -top-3 hidden rotate-6 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold shadow-lg sm:inline-flex">
        🎉 12 reacted
      </span>
      <span className="absolute -bottom-4 -left-3 hidden -rotate-3 rounded-2xl border border-line bg-surface px-3 py-2 text-xs shadow-lg sm:flex sm:items-center sm:gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-[hsl(18_58%_46%)] text-[0.6rem] font-bold text-white">
          B
        </span>
        <span>
          <span className="font-semibold">Bela</span>{' '}
          <span className="text-muted">this scene!!</span>
        </span>
      </span>
    </div>
  );
}

export function RoomPulseArt({ className = '' }: { className?: string }) {
  const people = [
    { label: 'A', name: 'Aman', style: { background: 'hsl(160 42% 36%)' }, pos: '-left-1 top-4 sm:left-2' },
    { label: 'B', name: 'Bela', style: { background: 'hsl(18 58% 46%)' }, pos: '-right-1 top-10 sm:right-4' },
    { label: 'R', name: 'Rhea', style: { background: 'hsl(268 38% 48%)' }, pos: 'left-4 -bottom-2 sm:left-8' },
    { label: 'J', name: 'Jay', style: { background: 'hsl(40 62% 44%)' }, pos: 'right-6 -bottom-3' },
  ];
  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      <div className="absolute h-[86%] w-[86%] rounded-full border border-dashed border-line-strong/70" aria-hidden="true" />
      <div className="relative grid h-36 w-36 place-items-center rounded-[2.2rem] bg-[var(--btn-bg)] text-[var(--btn-ink)] shadow-2xl sm:h-44 sm:w-44">
        <BrandMark className="h-16 w-16 sm:h-20 sm:w-20" />
      </div>
      {people.map((person) => (
        <span
          key={person.label}
          className={`absolute grid h-10 w-10 place-items-center rounded-full border-2 border-[var(--bg)] font-display text-sm font-semibold text-white shadow-lg ${person.pos}`}
          style={person.style}
          title={person.name}
        >
          {person.label}
        </span>
      ))}
      <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-3 py-1 text-[0.7rem] font-semibold text-muted shadow-md">
        <span className="mr-1.5 inline-flex items-center gap-1 text-live">
          <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
        </span>
        4 in the room
      </span>
      <span className="vr-float absolute -right-3 top-1/2 hidden rounded-full border border-line bg-surface px-2.5 py-1.5 text-sm shadow-lg sm:inline-flex">
        🔥
      </span>
      <span
        className="vr-float absolute -left-4 top-1/3 hidden rounded-full border border-line bg-surface px-2.5 py-1.5 text-sm shadow-lg sm:inline-flex"
        style={{ animationDelay: '-2.4s' }}
      >
        ❤️
      </span>
      <span
        className="vr-float absolute bottom-14 right-2 hidden rounded-full border border-line bg-surface px-2.5 py-1.5 text-sm shadow-lg sm:inline-flex"
        style={{ animationDelay: '-4s' }}
      >
        🎧
      </span>
    </div>
  );
}
