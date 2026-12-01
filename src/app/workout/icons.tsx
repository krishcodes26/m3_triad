'use client';

/** Shared inline icons for the workout screen (18px, 1.5px ink strokes). */

interface IconProps {
  className?: string;
}

function base(className?: string) {
  return {
    className,
    width: 18,
    height: 18,
    viewBox: '0 0 18 18',
    fill: 'none',
    'aria-hidden': true as const,
  };
}

export function IconPlus({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9 3v12M3 9h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconPlay({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M6 4.5l7 4.5-7 4.5v-9z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function IconBook({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 4.25c2.2-.8 4.2-.8 6 0 1.8-.8 3.8-.8 6 0v10c-2.2-.8-4.2-.8-6 0-1.8-.8-3.8-.8-6 0v-10z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 4.25v10" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function IconDumbbell({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M2 9h2M14 9h2M4 9h10M4 6.5v5M14 6.5v5M1.5 7.5v3M16.5 7.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconTimer({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="9" cy="10" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 7v3l2 1.5M7 2h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconCheck({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3.5 9.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconX({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M4.5 4.5l9 9M13.5 4.5l-9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconChevron({ className, dir = 'down' }: IconProps & { dir?: 'up' | 'down' | 'left' | 'right' }) {
  const rotate = { down: 0, up: 180, left: 90, right: -90 }[dir];
  return (
    <svg {...base(className)} style={{ transform: `rotate(${rotate}deg)` }}>
      <path d="M4.5 7l4.5 4.5L13.5 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconTrash({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 5h12M7 5V3.5h4V5M4.5 5l.75 9.5h7.5L13.5 5M7.5 7.5v5M10.5 7.5v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconEdit({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M12.5 3.5l2 2-8 8-3 .75.75-3 8.25-7.75z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSearch({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 12l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconArrow({ className, dir = 'up' }: IconProps & { dir?: 'up' | 'down' }) {
  return (
    <svg {...base(className)}>
      {dir === 'up'
        ? <path d="M9 14.5v-11M4.5 8L9 3.5 13.5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        : <path d="M9 3.5v11M4.5 10l4.5 4.5L13.5 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function IconTrophy({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M5 3h8v4.5a4 4 0 01-8 0V3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M5 5H2.75v1.25A2.75 2.75 0 005.5 9M13 5h2.25v1.25A2.75 2.75 0 0112.5 9M9 11.5V15M6 15h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconBolt({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M10 1.75L4 10h4l-1 6.25L13 8H9l1-6.25z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function IconHistory({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 9a6 6 0 106-6 6 6 0 00-4.75 2.35L3 6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3 3v3.5h3.5M9 6v3l2 1.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconStack({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9 2.5l6.5 3L9 8.5 2.5 5.5l6.5-3zM2.5 9l6.5 3 6.5-3M2.5 12.5l6.5 3 6.5-3" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function IconInfo({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 8v4M9 5.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconClock({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 5.5V9l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconShield({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9 2.25l5.5 2v4.5c0 3.25-2.2 5.75-5.5 7-3.3-1.25-5.5-3.75-5.5-7v-4.5l5.5-2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6.5 9l1.75 1.75L11.5 7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconFlame({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9.5 2c.4 2.4-.6 3.4-1.6 4.6C6.7 8.2 5.5 9.5 5.5 11.4A3.5 3.5 0 009 15a3.5 3.5 0 003.5-3.6c0-1.6-.8-2.6-1.6-3.6-.7-.9-1.3-1.8-1.4-3.3-.4.6-.7 1.1-1 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function IconCompare({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3.5 4.5h11M3.5 9h11M3.5 13.5h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6.5" cy="4.5" r="1.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="11.5" cy="9" r="1.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="7.5" cy="13.5" r="1.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function IconSwap({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 6.5h10.5M11 3.5l3 3-3 3M15 11.5H4.5M7 8.5l-3 3 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
