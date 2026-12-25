import { Link } from 'react-router-dom';

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 40V23.5C12 16.6 17.2 11 24 11C30.8 11 36 16.6 36 23.5V40"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M21 20.6L30.6 27L21 33.4Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type Props = {
  /** Destination for the wordmark. Pass null when it is decorative (e.g. inside a live room). */
  to?: string | null;
  compact?: boolean;
  className?: string;
};

export default function Brand({ to = '/', compact = false, className = '' }: Props) {
  const content = (
    <>
      <span className="brand__mark">
        <BrandMark className="h-[62%] w-[62%]" />
      </span>
      {!compact && (
        <span className="brand__word">
          vibe<em>rooms</em>
        </span>
      )}
    </>
  );

  if (to === null) {
    return (
      <span className={`brand ${className}`} aria-hidden="true">
        {content}
      </span>
    );
  }

  return (
    <Link to={to} aria-label="VibeRooms home" className={`brand ${className}`}>
      {content}
    </Link>
  );
}
