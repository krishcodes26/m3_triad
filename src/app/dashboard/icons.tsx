'use client';

/**
 * Dashboard icon set — one coherent 24px line family, consistent stroke weight.
 * Mirrors the reference iconography (task, bolt, timer, flame, history, flag…)
 * without pulling in an external icon dependency.
 */

import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function Base({ children, ...props }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function TaskIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M8 12l2.5 2.5L16 9" />
    </Base>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M13 2 4.5 13H11l-1 9L19 11h-6.5L13 2Z" />
    </Base>
  );
}

export function TimerIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 13.5V9M9.5 2h5M19 6.5l1.5 1.5" />
    </Base>
  );
}

export function FlameIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 3c3 3.5 6 6 6 10a6 6 0 0 1-12 0c0-1.6.6-3 1.6-4.3C9.2 7.2 12 6 12 3Z" />
      <path d="M12 21a3 3 0 0 0 3-3c0-1.6-1.3-2.7-3-4.5-1.7 1.8-3 2.9-3 4.5a3 3 0 0 0 3 3Z" />
    </Base>
  );
}

export function HistoryIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4h4" />
      <path d="M12 8v4.5l3 1.8" />
    </Base>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M5 21V4M5 5h11l-1.5 3.5L16 12H5" />
    </Base>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.5" />
    </Base>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Base>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 12.5 9.5 18 20 6" />
    </Base>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </Base>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M7 4.5 19 12 7 19.5V4.5Z" />
    </Base>
  );
}

export function ScheduleIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5V12l3 2" />
    </Base>
  );
}

export function BellIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 3a6 6 0 0 1 6 6c0 3 .8 4.2 1.6 5.4H4.4C5.2 13.2 6 12 6 9a6 6 0 0 1 6-6Z" />
      <path d="M10 18.5a2 2 0 0 0 4 0" />
    </Base>
  );
}

export function TuneIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </Base>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 5v14M5 12h14" />
    </Base>
  );
}

export function RestaurantIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M6 3v8a3 3 0 0 0 6 0V3M9 11v10" />
      <path d="M16 3c0 4 2 4.5 2 7v11" />
    </Base>
  );
}

export function WaterIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 3.5C12 3.5 6 10 6 14.5a6 6 0 0 0 12 0C18 10 12 3.5 12 3.5Z" />
    </Base>
  );
}

export function BedIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M3 8v11M3 13h18v6M21 19v-5a3 3 0 0 0-3-3h-6v2" />
      <path d="M6.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
    </Base>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 6.5C10.5 5 8 4.5 4.5 4.5v13c3.5 0 6 .5 7.5 2 1.5-1.5 4-2 7.5-2v-13c-3.5 0-6 .5-7.5 2Z" />
      <path d="M12 6.5v13" />
    </Base>
  );
}

export function DumbbellIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 9v6M7.5 6.5v11M16.5 6.5v11M20 9v6M7.5 12h9" />
    </Base>
  );
}

export function PsychologyIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M9.5 3.5A2.9 2.9 0 0 0 6.6 6a3 3 0 0 0-1.1 5.6A3 3 0 0 0 8 17h1.5v3h5v-3H16a3 3 0 0 0 2.5-5.4A3 3 0 0 0 17.4 6a2.9 2.9 0 0 0-2.9-2.5 2.9 2.9 0 0 0-2.5 1.4 2.9 2.9 0 0 0-2.5-1.4Z" />
      <path d="M12 4.9V20" />
    </Base>
  );
}

export function PaymentsIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 6.8v10.4M15 9.2c0-1.4-1.3-2.5-3-2.5s-3 1-3 2.4c0 3.3 6 1.6 6 4.8 0 1.4-1.3 2.4-3 2.4s-3-1.1-3-2.5" />
    </Base>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 3 5 5.5v5.4c0 4.4 3 8 7 9.6 4-1.6 7-5.2 7-9.6V5.5L12 3Z" />
    </Base>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </Base>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M8 5v14M16 5v14" />
    </Base>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Base>
  );
}
