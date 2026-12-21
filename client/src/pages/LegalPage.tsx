import { Link } from 'react-router-dom';
import { LEGAL_DOCS, LEGAL_LINKS, type LegalSlug } from '../lib/legal';
import Brand from '../components/ui/Brand';
import Icon from '../components/ui/Icon';
import MaskReveal from '../components/ui/MaskReveal';
import SiteFooter from '../components/ui/SiteFooter';
import ThemeLamp from '../components/ui/ThemeLamp';

export default function LegalPage({ slug }: { slug: LegalSlug }) {
  const doc = LEGAL_DOCS[slug];

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[28rem] bg-[radial-gradient(65%_80%_at_20%_0%,var(--accent-soft),transparent_68%),radial-gradient(45%_70%_at_90%_10%,var(--teal-soft),transparent_65%)]"
      />
      <div
        aria-hidden="true"
        className="vr-grain pointer-events-none absolute inset-x-0 top-0 -z-0 h-[28rem] mix-blend-overlay"
      />

      <header className="site-header sticky top-0 z-40 border-b border-line/70" data-scrolled="false">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6"
        >
          <Brand to="/" />
          <div className="flex items-center gap-2">
            <ThemeLamp />
            <Link to="/rooms" className="btn btn-secondary btn-sm">
              Browse rooms
            </Link>
          </div>
        </nav>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        <nav aria-label="Legal pages" className="flex flex-wrap gap-1.5">
          {LEGAL_LINKS.map((entry) => {
            const active = entry.slug === slug;
            return (
              <Link
                key={entry.slug}
                to={entry.path}
                aria-current={active ? 'page' : undefined}
                className={`chip chip--button ${active ? 'chip--active' : ''}`}
              >
                {entry.navLabel}
              </Link>
            );
          })}
        </nav>

        <div className="mt-9 grid gap-10 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:gap-16">
          <div>
            <MaskReveal>
              <p className="vr-eyebrow">{doc.eyebrow}</p>
              <h1 className="mt-3 text-balance font-display text-[clamp(2.3rem,5.2vw,3.9rem)] font-semibold leading-[0.98] tracking-[-0.035em]">
                {doc.title}
              </h1>
              <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted">{doc.summary}</p>
            </MaskReveal>

            <div className="card-soft mt-7 flex items-start gap-3 p-4 text-sm">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-pink-soft text-accent">
                <Icon name="sparkles" size={17} />
              </span>
              <p className="leading-relaxed text-muted">
                <span className="font-semibold text-ink">Plain-language starter.</span> Last
                updated {doc.updated}. This is a template that describes how the current
                VibeRooms codebase behaves — not legal advice. Have it reviewed for your
                deployment before launch.
              </p>
            </div>

            <Link to="/contact" className="btn btn-secondary btn-sm mt-5">
              Questions? See Contact
              <Icon name="arrowRight" size={14} />
            </Link>
          </div>

          <article className="card relative overflow-hidden p-6 sm:p-9">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,var(--pink-soft),transparent_68%)]"
            />
            <div className="relative space-y-9">
              {doc.sections.map((section, index) => (
                <section key={section.heading}>
                  <div className="flex items-start gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line-strong font-display text-sm font-semibold text-accent">
                      {index + 1}
                    </span>
                    <h2 className="pt-1 font-display text-[1.45rem] font-semibold leading-tight tracking-tight">
                      {section.heading}
                    </h2>
                  </div>
                  <div className="mt-3 space-y-3 pl-0 text-[0.95rem] leading-relaxed text-muted sm:pl-11">
                    {section.paragraphs.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                    {section.bullets && (
                      <ul className="space-y-2 pt-1">
                        {section.bullets.map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2.5">
                            <span className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              ))}
            </div>
          </article>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="btn btn-ghost btn-sm">
            <Icon name="arrowRight" size={14} className="rotate-180" />
            Back home
          </Link>
          <Link to="/rooms" className="btn btn-primary btn-sm">
            Open the lobby
            <Icon name="arrowRight" size={14} />
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
