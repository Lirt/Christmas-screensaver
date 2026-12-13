import type { HTMLAttributes } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Darker shadow for use on the blue wall background. */
  onWall?: boolean;
  /** No bottom shadow (e.g. a card nested in a card). */
  flat?: boolean;
}

/** White card, radius 20, hard bottom shadow. */
export function Card({ onWall, flat, className, ...rest }: CardProps) {
  const cls = ['toy-card', onWall && 'toy-card--wall', flat && 'toy-card--flat', className].filter(Boolean).join(' ');
  return <div className={cls} {...rest} />;
}
