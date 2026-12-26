import type { CSSProperties } from 'react';

export type IconName =
  | 'play'
  | 'pause'
  | 'star'
  | 'arrowUp'
  | 'arrowDown'
  | 'trash'
  | 'flag'
  | 'x'
  | 'check'
  | 'copy'
  | 'search'
  | 'link'
  | 'users'
  | 'door'
  | 'settings'
  | 'plus'
  | 'music'
  | 'video'
  | 'theater'
  | 'chevronDown'
  | 'arrowRight'
  | 'sparkles'
  | 'send'
  | 'smile'
  | 'disc'
  | 'clock'
  | 'mic'
  | 'micOff'
  | 'camera'
  | 'cameraOff'
  | 'screen'
  | 'screenOff'
  | 'more'
  | 'volume'
  | 'volumeX'
  | 'lock'
  | 'download';

type Props = {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
  filled?: boolean;
  style?: CSSProperties;
};

const FILLED: Partial<Record<IconName, boolean>> = { play: true, star: true };

export default function Icon({
  name,
  size = 18,
  className = '',
  strokeWidth = 1.8,
  filled,
  style,
}: Props) {
  const solid = filled ?? FILLED[name] ?? false;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={solid ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      style={style}
      aria-hidden="true"
    >
      {paths(name, solid)}
    </svg>
  );
}

function paths(name: IconName, solid: boolean) {
  switch (name) {
    case 'play':
      return <path d="M7.5 5.2v13.6a.6.6 0 0 0 .92.51l10.8-6.8a.6.6 0 0 0 0-1.02L8.42 4.69a.6.6 0 0 0-.92.51Z" />;
    case 'pause':
      return (
        <>
          <rect x="6.5" y="5" width="3.6" height="14" rx="1.1" />
          <rect x="13.9" y="5" width="3.6" height="14" rx="1.1" />
        </>
      );
    case 'star':
      return (
        <path
          fill={solid ? 'currentColor' : 'none'}
          d="M12 3.6l2.5 5.1 5.6.8-4 3.95.94 5.55L12 16.4 6.96 19l.94-5.55-4-3.95 5.6-.8L12 3.6Z"
        />
      );
    case 'arrowUp':
      return <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />;
    case 'arrowDown':
      return <path d="M12 5v14M18.5 12.5L12 19l-6.5-6.5" />;
    case 'trash':
      return <path d="M4 6.5h16M9 6.5V4.6h6v1.9M18.2 6.5l-.9 12.4a1.6 1.6 0 0 1-1.6 1.5H8.3a1.6 1.6 0 0 1-1.6-1.5L5.8 6.5M10 10.5v6M14 10.5v6" />;
    case 'flag':
      return <path d="M5.5 21V4.2c2.8-1.6 5.6 1.4 8.6 0 1.6-.8 3-.9 4.2-.7v10.2c-1.2-.2-2.6-.1-4.2.7-3 1.4-5.8-1.6-8.6 0" />;
    case 'x':
      return <path d="M6 6l12 12M18 6L6 18" />;
    case 'check':
      return <path d="M4.8 12.6l4.7 4.7L19.4 6.8" />;
    case 'copy':
      return (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2.2" />
          <path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 4h8a1.5 1.5 0 0 1 1.5 1.5V6" />
        </>
      );
    case 'search':
      return (
        <>
          <circle cx="11" cy="11" r="6.6" />
          <path d="M20.5 20.5l-4.4-4.4" />
        </>
      );
    case 'link':
      return <path d="M10 13.4a4.6 4.6 0 0 0 6.9.5l2.8-2.8a4.6 4.6 0 0 0-6.5-6.5l-1.4 1.4M14 10.6a4.6 4.6 0 0 0-6.9-.5l-2.8 2.8a4.6 4.6 0 0 0 6.5 6.5l1.4-1.4" />;
    case 'users':
      return (
        <>
          <circle cx="9" cy="8.5" r="3.3" />
          <path d="M2.8 19.4c.5-3.2 2.9-5 6.2-5s5.7 1.8 6.2 5" />
          <path d="M15.6 5.6a3.3 3.3 0 0 1 0 5.9M17.4 14.7c2.1.5 3.5 2.2 3.8 4.7" />
        </>
      );
    case 'door':
      return <path d="M9.5 4H6.2A1.7 1.7 0 0 0 4.5 5.7v12.6A1.7 1.7 0 0 0 6.2 20h3.3M15 16.8l4.8-4.8L15 7.2M19.8 12H9.2" />;
    case 'settings':
      return <path d="M4 7h9M17.5 7H20M4 17h2.5M11 17h9M4 12h5M13 12h7M15.5 4.8v4.4M9 14.8v4.4M11 9.8v4.4" />;
    case 'plus':
      return <path d="M12 5v14M5 12h14" />;
    case 'music':
      return (
        <>
          <path d="M9 17.5V5.6l10-2v11.6" />
          <circle cx="6.2" cy="17.6" r="2.8" />
          <circle cx="16.2" cy="15.4" r="2.8" />
        </>
      );
    case 'video':
      return (
        <>
          <rect x="3" y="6" width="12.5" height="12" rx="2.4" />
          <path d="M15.5 10.4l5.5-3.2v9.6l-5.5-3.2" />
        </>
      );
    case 'theater':
      return <path d="M8.5 3.8H6A2.2 2.2 0 0 0 3.8 6v2.5M15.5 3.8H18A2.2 2.2 0 0 1 20.2 6v2.5M8.5 20.2H6A2.2 2.2 0 0 1 3.8 18v-2.5M15.5 20.2H18a2.2 2.2 0 0 0 2.2-2.2v-2.5" />;
    case 'chevronDown':
      return <path d="M6 9.2l6 6 6-6" />;
    case 'arrowRight':
      return <path d="M4.5 12h15M13.5 6l6 6-6 6" />;
    case 'sparkles':
      return (
        <>
          <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5Z" />
          <path d="M18.8 15.5l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1Z" />
        </>
      );
    case 'send':
      return <path d="M20.8 3.2L10.6 13.4M20.8 3.2l-6.6 18.6-3.6-8.4-8.4-3.6 18.6-6.6Z" />;
    case 'smile':
      return (
        <>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M8.3 14.2a4.4 4.4 0 0 0 7.4 0M9 9.5h.01M15 9.5h.01" />
        </>
      );
    case 'disc':
      return (
        <>
          <circle cx="12" cy="12" r="8.6" />
          <circle cx="12" cy="12" r="2.2" />
        </>
      );
    case 'clock':
      return (
        <>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 7.5V12l3 1.8" />
        </>
      );
    case 'mic':
      return (
        <>
          <rect x="9" y="3.2" width="6" height="11" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
        </>
      );
    case 'micOff':
      return (
        <>
          <path d="M9 9.2V6.2a3 3 0 0 1 5.8-1M15 11.5a3 3 0 0 1-5.6 1.4M5.5 11.5a6.5 6.5 0 0 0 10.6 5M12 18v3M9 21h6M4 4l16 16" />
        </>
      );
    case 'camera':
      return (
        <>
          <rect x="3" y="6" width="18" height="13.5" rx="3" />
          <circle cx="12" cy="12.8" r="3.2" />
          <path d="M8 6l1.3-2h5.4L16 6" />
        </>
      );
    case 'cameraOff':
      return (
        <>
          <path d="M7.5 6h9A3.5 3.5 0 0 1 20 9.5v7a3.4 3.4 0 0 1-.7 2.1M16.5 19.5H6.5A3.5 3.5 0 0 1 3 16V9.5a3.5 3.5 0 0 1 2.5-3.35M9 12.8a3.2 3.2 0 0 0 5.2 2.4M8 6l1.3-2h5.4L16 6M4 4l16 16" />
        </>
      );
    case 'screen':
      return (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="2.2" />
          <path d="M8.5 20h7M12 16.5V20" />
        </>
      );
    case 'screenOff':
      return (
        <>
          <path d="M6 4.5h12.8A2.2 2.2 0 0 1 21 6.7v7.6a2.2 2.2 0 0 1-1 1.85M17.5 16.5H4.2A1.2 1.2 0 0 1 3 15.3V6.7a2.2 2.2 0 0 1 1.2-2M8.5 20h7M12 16.5V20M4 4l16 16" />
        </>
      );
    case 'more':
      return (
        <>
          <circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </>
      );
    case 'volume':
      return (
        <>
          <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
          <path d="M15.5 9.2a4.2 4.2 0 0 1 0 5.6M18.2 6.6a7.8 7.8 0 0 1 0 10.8" />
        </>
      );
    case 'volumeX':
      return (
        <>
          <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4zM15.5 9.5l4.5 5M20 9.5l-4.5 5" />
        </>
      );
    case 'lock':
      return (
        <>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2" />
        </>
      );
    case 'download':
      return <path d="M12 4v11M7.5 10.8L12 15.2l4.5-4.4M5 19.5h14" />;
  }
}
