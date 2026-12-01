/** Shared line icons for the calendar page. 18×18, 1.5px strokes. */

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

export function IconCalendar({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="1.75" y="3.75" width="14.5" height="12.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.75 7.75h14.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 1.75V5.25M12 1.75V5.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export function IconCalendarCheck({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="1.75" y="3.75" width="14.5" height="12.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.75 7.75h14.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.75 1.75V5.25M12.25 1.75V5.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6 11.5l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconPlus({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 3.5v11M3.5 9h11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </Svg>
  );
}

export function IconChevron({ className, size, dir = 'right' }: IconProps & { dir?: 'left' | 'right' }) {
  return (
    <Svg className={className} size={size}>
      {dir === 'left'
        ? <path d="M11 3.5L5.5 9l5.5 5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        : <path d="M7 3.5L12.5 9 7 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}

export function IconChevronDown({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M3.5 7L9 12.5 14.5 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconDownload({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 2.5v8.5M5.5 7.5L9 11l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 12.5v2.25a.75.75 0 00.75.75h11.5a.75.75 0 00.75-.75V12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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

export function IconInfo({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 8v4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="5.4" r="0.85" fill="currentColor" />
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

export function IconX({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M4.5 4.5l9 9M13.5 4.5l-9 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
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

export function IconBolt({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M10.25 1.75L3.5 10.25h5l-.75 6 6.75-8.5h-5l.75-6z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconFlame({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9.6 1.75s.65 2.6-1.4 4.3C6 7.8 5 9.1 5 11a4 4 0 008 0c0-2.2-1.3-3.6-1.3-3.6s-.6 1.4-1.6 1.6c0-2.6-.5-5.6-.5-7.25z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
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

export function IconLock({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="3.25" y="8" width="11.5" height="8" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.75 8V5.75a3.25 3.25 0 016.5 0V8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9 11v2.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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

export function IconDumbbell({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M2 9h2M14 9h2M4 9h10M4 6.5V11.5M14 6.5V11.5M1 7.5V10.5M17 7.5V10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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

export function IconCoins({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11.2 5.3a4.75 4.75 0 11-3.9 7.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7 4.75v4.5M5.4 6.3h2.4a1 1 0 010 2H5.6a1 1 0 000 2h2.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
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

export function IconAlert({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M9 2.25L16.25 15H1.75L9 2.25z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 6.75v3.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="12.75" r="0.85" fill="currentColor" />
    </Svg>
  );
}

export function IconList({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M6.5 4.5h9M6.5 9h9M6.5 13.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="3" cy="4.5" r="0.9" fill="currentColor" />
      <circle cx="3" cy="9" r="0.9" fill="currentColor" />
      <circle cx="3" cy="13.5" r="0.9" fill="currentColor" />
    </Svg>
  );
}

export function IconReport({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <path d="M4 1.75h7l3 3v11.5H4V1.75z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M11 1.75v3.25h3.25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6.5 9h5M6.5 11.5h5M6.5 6.5h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </Svg>
  );
}

export function IconCopy({ className, size }: IconProps) {
  return (
    <Svg className={className} size={size}>
      <rect x="6" y="6" width="9.5" height="9.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 6V3.5a1 1 0 00-1-1H3.5a1 1 0 00-1 1V11a1 1 0 001 1H6" stroke="currentColor" strokeWidth="1.5" />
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
