/** Inline line icons for the nutrition screen. 1.6 px strokes, currentColor. */

interface IconProps {
  className?: string;
}

const base = {
  width: 18,
  height: 18,
  viewBox: '0 0 18 18',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function IconFlame({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9.4 1.8c.6 3-1.1 4.2-2.2 5.4C6 8.5 5.2 9.9 5.2 11.5a3.8 3.8 0 007.6 0c0-2.3-1.3-4.4-2.6-5.8.1 1.6-.5 2.7-1.4 3.3.4-3.2-.4-5.7-1.4-7.2z" />
      <path d="M9 16.1v.6" />
    </svg>
  );
}

export function IconProtein({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M5.1 12.9a4.1 4.1 0 01-.4-6.4c1.3-1.7 3.6-2.1 5.4-1.1 2.1 1 3.1 3.5 2.2 5.6-.9 2.1-3.4 3.3-5.5 2.4" />
      <path d="M5.5 13.2l-2.2 2.2M2.7 14l1.3 1.3" />
    </svg>
  );
}

export function IconLeaf({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M15.6 2.4C9.3 2.3 4.4 5.2 4.1 10.1c-.2 3.1 2.2 5.5 5.1 5.3 4.7-.4 6.2-6 6.4-13z" />
      <path d="M3 16c2.4-4.3 5.2-6.8 9.2-8.6" />
    </svg>
  );
}

export function IconDroplet({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 1.9S4.2 7.1 4.2 10.8a4.8 4.8 0 009.6 0C13.8 7.1 9 1.9 9 1.9z" />
    </svg>
  );
}

export function IconPlus({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 3.2v11.6M3.2 9h11.6" />
    </svg>
  );
}

export function IconMinus({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.2 9h11.6" />
    </svg>
  );
}

export function IconSearch({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="7.8" cy="7.8" r="5.2" />
      <path d="M11.7 11.7l3.6 3.6" />
    </svg>
  );
}

export function IconChevronLeft({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M11 3.2L5.2 9l5.8 5.8" />
    </svg>
  );
}

export function IconChevronRight({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M7 3.2L12.8 9 7 14.8" />
    </svg>
  );
}

export function IconTrash({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M2.8 4.4h12.4M6.4 4.4V2.8h5.2v1.6M4.4 4.4l.8 10.2a1.2 1.2 0 001.2 1.1h5.2a1.2 1.2 0 001.2-1.1l.8-10.2" />
      <path d="M7.4 7.3v5.5M10.6 7.3v5.5" />
    </svg>
  );
}

export function IconEdit({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3 15l.8-3.4 8-8a1.7 1.7 0 012.4 0l.2.2a1.7 1.7 0 010 2.4l-8 8L3 15z" />
      <path d="M10.8 4.7l2.5 2.5" />
    </svg>
  );
}

export function IconCheck({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.2 9.5l3.6 3.6 8-8.6" />
    </svg>
  );
}

export function IconInfo({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="9" cy="9" r="7" />
      <path d="M9 8v5M9 5.3v.1" />
    </svg>
  );
}

export function IconTarget({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="9" cy="9" r="6.8" />
      <circle cx="9" cy="9" r="3.5" />
      <circle cx="9" cy="9" r=".7" />
    </svg>
  );
}

export function IconChart({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 2.2a6.8 6.8 0 106.8 6.8H9V2.2z" />
      <path d="M11.8 2.6a6.8 6.8 0 013.6 3.6h-3.6V2.6z" />
    </svg>
  );
}

export function IconCalendar({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="2.4" y="3.6" width="13.2" height="12" rx="1.2" />
      <path d="M2.4 7.2h13.2M6 2v3M12 2v3" />
    </svg>
  );
}

export function IconX({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4 4l10 10M14 4L4 14" />
    </svg>
  );
}

export function IconSpark({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 1.8l1.5 4.5 4.5 1.5-4.5 1.5L9 13.8l-1.5-4.5L3 7.8l4.5-1.5L9 1.8z" />
      <path d="M14.4 12.2l.6 1.8 1.8.6-1.8.6-.6 1.8-.6-1.8-1.8-.6 1.8-.6.6-1.8z" />
    </svg>
  );
}

export function IconSalt({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4.2 5.2h9.6l1.2 9.4a1.2 1.2 0 01-1.2 1.4H4.2A1.2 1.2 0 013 14.6l1.2-9.4z" />
      <path d="M6.8 5.2V3.6A1.2 1.2 0 018 2.4h2a1.2 1.2 0 011.2 1.2v1.6M6.4 9h.1M9 10.8h.1M11.6 8.8h.1" />
    </svg>
  );
}

export function IconScale({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M2.6 14.6h12.8M4.8 14.6l1.8-7.2h4.8l1.8 7.2" />
      <path d="M9 7.4V4.2M6.8 4.2h4.4" />
    </svg>
  );
}

export function IconAlert({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 2.2l7.2 13.2H1.8L9 2.2z" />
      <path d="M9 7v3.6M9 13.1v.1" />
    </svg>
  );
}

export function IconBowl({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M2.2 8.2h13.6a6.8 6.8 0 01-13.6 0z" />
      <path d="M6.4 4.2c0-1.1.8-2 1.8-2M10.4 4.6c0-1.4 1-2.4 2.2-2.4" />
      <path d="M4.2 15.4h9.6" />
    </svg>
  );
}

export function IconSave({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.2 2.6h9.4l2.2 2.2v10.6H3.2V2.6z" />
      <path d="M6 2.6v4.2h6V2.6M6 15.4v-4.2h6v4.2" />
    </svg>
  );
}

export function IconArrow({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.2 9h11.4M10.4 4.8L14.6 9l-4.2 4.2" />
    </svg>
  );
}

export function IconClock({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="9" cy="9" r="7" />
      <path d="M9 4.8V9l3 1.8" />
    </svg>
  );
}

export function IconWater({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M9 1.9S4.2 7.1 4.2 10.8a4.8 4.8 0 009.6 0C13.8 7.1 9 1.9 9 1.9z" />
      <path d="M6.6 11a2.4 2.4 0 002.4 2.4" />
    </svg>
  );
}
