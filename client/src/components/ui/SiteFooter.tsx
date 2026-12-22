import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_LINKS } from '../../lib/legal';
import { useScrolled } from '../../lib/hooks';
import { useFeedback } from '../FeedbackProvider';
import Brand from './Brand';
import ThemeLamp from './ThemeLamp';

type Props = {
  /** Slim single-band footer for the room screen. */
  compact?: boolean;
  className?: string;
};

/**
 * Shared footer with grouped links and legal pages. Its frosted surface
 * deepens while the page scrolls, while the wordmark stays crisp and legible.
 */
export default function SiteFooter({ compact = false, className = '' }: Props) {
  const scrolled = useScrolled(6);
  const feedback = useFeedback();

  if (compact) {
    return (
      <footer
        className={`site-footer site-footer--compact ${className}`}
        data-scrolled={scrolled}
      >
        <Brand to="/" compact />
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {LEGAL_LINKS.map((doc) => (
            <Link key={doc.slug} to={doc.path} className="site-footer__link">
              {doc.navLabel.replace(' & Storage', '').replace(' & Removal', '').replace(' of Use', '')}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="site-footer__link"
            aria-haspopup="dialog"
            onClick={() => feedback?.openCommunityFeedback()}
          >
            Community
          </button>
          <button
            type="button"
            className="site-footer__link"
            aria-haspopup="dialog"
            onClick={() => feedback?.openFeedback()}
          >
            Feedback
          </button>
          <p className="text-[0.68rem] text-faint">© {new Date().getFullYear()} VibeRooms</p>
        </div>
      </footer>
    );
  }

  return (
    <footer className={`site-footer ${className}`} data-scrolled={scrolled}>
      <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 pb-8 pt-12 sm:px-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] lg:gap-8">
        <div className="max-w-sm">
          <Brand to="/" />
          <p className="mt-3 text-sm leading-relaxed text-muted">
            A shared room for music and watch parties. Guest-first, browser-based, and best
            enjoyed with other people.
          </p>
          <div className="mt-5 flex items-center gap-2.5">
            <ThemeLamp />
            <span className="text-xs text-faint">Switch between cream paper days and teal-lit nights.</span>
          </div>
        </div>

        <FooterColumn title="Explore">
          <Link to="/#story" className="site-footer__link">The idea</Link>
          <Link to="/#rooms" className="site-footer__link">Live rooms</Link>
          <Link to="/#how" className="site-footer__link">How it works</Link>
          <Link to="/rooms" className="site-footer__link">Browse the lobby</Link>
          <Link to="/rooms?create=1" className="site-footer__link">Start a room</Link>
        </FooterColumn>

        <FooterColumn title="Legal">
          {LEGAL_LINKS.slice(0, 4).map((doc) => (
            <Link key={doc.slug} to={doc.path} className="site-footer__link">
              {doc.navLabel}
            </Link>
          ))}
        </FooterColumn>

        <FooterColumn title="Community">
          <Link to="/guidelines" className="site-footer__link">Community Guidelines</Link>
          <Link to="/copyright" className="site-footer__link">Copyright &amp; Content Removal</Link>
          <Link to="/cookies" className="site-footer__link">Cookies &amp; Storage</Link>
          <Link to="/contact" className="site-footer__link">Contact</Link>
          <button
            type="button"
            className="site-footer__link"
            aria-haspopup="dialog"
            onClick={() => feedback?.openCommunityFeedback()}
          >
            Community feedback
          </button>
          <button
            type="button"
            className="site-footer__link"
            aria-haspopup="dialog"
            onClick={() => feedback?.openFeedback()}
          >
            Send feedback
          </button>
        </FooterColumn>
      </div>

      <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-1.5 border-t border-line/80 px-4 py-5 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>© {new Date().getFullYear()} VibeRooms. Built for watching and listening together.</p>
        <p className="max-w-xl sm:text-right">
          Music &amp; video stay on their original sources. Policies are plain-language templates —
          have them reviewed before relying on them.
        </p>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="vr-panel-title">{title}</h2>
      <div className="mt-3 flex flex-col items-start gap-2 text-sm text-muted">{children}</div>
    </div>
  );
}
