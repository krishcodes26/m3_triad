'use client';

/**
 * Side-burst confetti.
 *
 * A single layer mounted once in the provider tree listens for
 * `burstConfetti()`. Pieces fire inward from the left and right edges of the
 * viewport whenever a task, mission or quest is completed.
 */

import { useEffect, useMemo, useState } from 'react';
import styles from './Confetti.module.css';

export type ConfettiIntensity = 'small' | 'medium' | 'large';

const EVENT_NAME = 'm3triad:confetti';

const COLORS = [
  '#4F46E5', '#3525CD', '#6FFBBE', '#005338',
  '#B61722', '#FFDAD7', '#E2DFFF', '#F0AD4E', '#FFC93C',
];

interface Piece {
  id: number;
  side: 'left' | 'right';
  top: number;
  dx: number;
  dy: number;
  rot: number;
  delay: number;
  duration: number;
  color: string;
  width: number;
  height: number;
  round: boolean;
}

interface Burst {
  id: number;
  pieces: Piece[];
}

let burstSequence = 0;

export function burstConfetti(intensity: ConfettiIntensity = 'medium'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { intensity } }));
}

const PIECES_BY_INTENSITY: Record<ConfettiIntensity, number> = {
  small: 22,
  medium: 38,
  large: 64,
};

function makeBurst(intensity: ConfettiIntensity): Burst {
  const count = PIECES_BY_INTENSITY[intensity];
  const pieces: Piece[] = Array.from({ length: count }, (_, index) => {
    const side: Piece['side'] = index % 2 === 0 ? 'left' : 'right';
    const reach = 34 + Math.random() * 48;      // how far across the screen
    const lift = 90 + Math.random() * 220;      // upward arc before falling
    const fall = 160 + Math.random() * 320;     // gravity drop
    return {
      id: burstSequence * 1000 + index,
      side,
      top: 24 + Math.random() * 56,
      dx: (side === 'left' ? 1 : -1) * reach * 10,
      dy: fall - lift,
      rot: (Math.random() * 2 - 1) * 900,
      delay: Math.random() * 90,
      duration: 1500 + Math.random() * 900,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      width: 6 + Math.random() * 7,
      height: 4 + Math.random() * 8,
      round: Math.random() > 0.72,
    };
  });
  burstSequence += 1;
  return { id: burstSequence, pieces };
}

export function ConfettiLayer() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const onBurst = (event: Event) => {
      const detail = (event as CustomEvent<{ intensity?: ConfettiIntensity }>).detail;
      const burst = makeBurst(detail?.intensity ?? 'medium');
      setBursts(current => [...current.slice(-3), burst]);
      window.setTimeout(() => {
        setBursts(current => current.filter(item => item.id !== burst.id));
      }, 2600);
    };
    window.addEventListener(EVENT_NAME, onBurst);
    return () => window.removeEventListener(EVENT_NAME, onBurst);
  }, [reducedMotion]);

  const piecesByBurst = useMemo(
    () => bursts.map(burst => ({ id: burst.id, pieces: burst.pieces })),
    [bursts]
  );

  if (reducedMotion) return null;

  return (
    <div className={styles.layer} aria-hidden="true">
      {piecesByBurst.map(burst => (
        <div key={burst.id} className={styles.burst}>
          {burst.pieces.map(piece => (
            <span
              key={piece.id}
              className={`${styles.piece} ${piece.side === 'left' ? styles.fromLeft : styles.fromRight}`}
              style={{
                top: `${piece.top}vh`,
                width: piece.width,
                height: piece.round ? piece.width : piece.height,
                backgroundColor: piece.color,
                borderRadius: piece.round ? '50%' : 1,
                animationDelay: `${piece.delay}ms`,
                animationDuration: `${piece.duration}ms`,
                '--dx': `${piece.dx}px`,
                '--dy': `${piece.dy}px`,
                '--rot': `${piece.rot}deg`,
              } as React.CSSProperties}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}
