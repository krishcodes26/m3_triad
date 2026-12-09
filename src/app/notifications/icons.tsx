/** Shared 18×18 line icons for the notifications screen. */

interface IconProps {
  className?: string;
  size?: number;
}

function Svg({ children, className, size = 18 }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconBell({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 2a5.5 5.5 0 015.5 5.5c0 2.5.75 3.5 1.5 4.5H2c.75-1 1.5-2 1.5-4.5A5.5 5.5 0 019 2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M7.25 15a1.75 1.75 0 003.5 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconInbox({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M2 9.5h3.5l1.25 2h4.5L12.5 9.5H16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M3.5 3h11l1.5 6.5V15H2V9.5L3.5 3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconCheckCheck({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M1.75 9.25l3 3L11 4.75" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 12.25l3.25-3.5M10.5 12.25l5.75-7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconArchive({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="2" y="3" width="14" height="3.5" rx="0.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.25 6.5V15h11.5V6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7.25 9.25h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconSliders({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M2.5 5h13M2.5 9h13M2.5 13h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="5" r="1.75" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="9" r="1.75" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="7.5" cy="13" r="1.75" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
    </Svg>
  );
}

export function IconClock({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 4.75V9l2.75 1.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconShield({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 1.75l6 2.25v4.6c0 3.3-2.5 6-6 7.65-3.5-1.65-6-4.35-6-7.65V4L9 1.75z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6.25 9l1.9 1.9 3.6-3.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconBolt({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M10.25 1.75L3.5 10.25h5l-.75 6 6.75-8.5h-5l.75-6z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconTarget({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="9" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="9" cy="9" r="0.9" fill="currentColor" />
    </Svg>
  );
}

export function IconFlag({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M4 16V2.5M4 3h9.5l-1.5 3 1.5 3H4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconTrophy({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M5 2.5h8v4a4 4 0 01-8 0v-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M5 4H2.75v1.25A2.75 2.75 0 005.5 8M13 4h2.25v1.25A2.75 2.75 0 0112.5 8M9 10.5V14M6.25 15.5h5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconLock({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="3.25" y="8" width="11.5" height="8" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.75 8V5.75a3.25 3.25 0 016.5 0V8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9 11v2.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconBrain({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 3.2v11.6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M9 4.2A2.6 2.6 0 006.4 1.8c-1.7 0-2.9 1.3-2.9 2.9 0 .4.1.8.2 1.1A2.9 2.9 0 002 8.6c0 1.4.9 2.5 2.1 2.8a2.7 2.7 0 002.5 3.4c1 0 1.9-.6 2.4-1.4" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9 4.2a2.6 2.6 0 012.6-2.4c1.7 0 2.9 1.3 2.9 2.9 0 .4-.1.8-.2 1.1a2.9 2.9 0 011.7 2.8c0 1.4-.9 2.5-2.1 2.8a2.7 2.7 0 01-2.5 3.4c-1 0-1.9-.6-2.4-1.4" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconRepeat({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M3 7.5V6a2 2 0 012-2h8.5M11 1.75L13.75 4 11 6.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 10.5V12a2 2 0 01-2 2H4.5M7 16.25L4.25 14 7 11.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconMail({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="1.75" y="3.75" width="14.5" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.25 4.5L9 9.75l6.75-5.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconMonitor({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="1.75" y="2.75" width="14.5" height="9.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.25 15.25h5.5M9 12.25v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconMoon({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M15.25 11.25A6.25 6.25 0 016.75 2.75 6.5 6.5 0 1015.25 11.25z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconSun({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="3.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 1.25v1.5M9 15.25v1.5M1.25 9h1.5M15.25 9h1.5M3.5 3.5l1.05 1.05M13.45 13.45L14.5 14.5M14.5 3.5l-1.05 1.05M4.55 13.45L3.5 14.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </Svg>
  );
}

export function IconCheck({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M3.25 9.25l3.6 3.6 7.9-8.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconCheckCircle({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.75 9.1l2.1 2.1 4.4-4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconInfo({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 8v4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="5.4" r="0.85" fill="currentColor" />
    </Svg>
  );
}

export function IconAlert({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 2.25L16.25 15H1.75L9 2.25z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 6.75v3.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="12.75" r="0.85" fill="currentColor" />
    </Svg>
  );
}

export function IconRotate({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M3 7.5a6 6 0 109.5-4.75M3 2.5v5h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconX({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M4.5 4.5l9 9M13.5 4.5l-9 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </Svg>
  );
}

export function IconExternal({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M7 3.5H3.75a.75.75 0 00-.75.75v10a.75.75 0 00.75.75h10a.75.75 0 00.75-.75V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10.5 2.5H15.5V7.5M15 3L8.5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconLink({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M7.25 10.75l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M5.5 12.5L4 14a2.83 2.83 0 01-4-4l2.25-2.25a2.83 2.83 0 014 0" transform="translate(2 1)" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M12.5 5.5L14 4a2.83 2.83 0 014 4l-2.25 2.25a2.83 2.83 0 01-4 0" transform="translate(-2 -1)" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </Svg>
  );
}

export function IconFilter({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M2.25 3.5h13.5L10.5 9.5v5l-3 1.5V9.5L2.25 3.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconWifiOff({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M2 6.5a11 11 0 013.2-1.9M8.5 4.1a11 11 0 017.5 2.4M5 10a7 7 0 012.1-1.2M11 8.8A7 7 0 0113 10M7.25 13.25a3 3 0 013.5 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M2 2l14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="15.25" r="0.9" fill="currentColor" />
    </Svg>
  );
}

export function IconEye({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M1.5 9s2.75-5 7.5-5 7.5 5 7.5 5-2.75 5-7.5 5-7.5-5-7.5-5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="9" cy="9" r="2.25" stroke="currentColor" strokeWidth="1.5" />
    </Svg>
  );
}
