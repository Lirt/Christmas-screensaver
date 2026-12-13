import type { HTMLAttributes } from 'react';

export interface PillProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'white' | 'green' | 'yellow' | 'red' | 'navy';
}

/** Small non-interactive rounded label: status pill ("Saved"), "Updated" badge, counts. */
export function Pill({ tone = 'white', className, ...rest }: PillProps) {
  const cls = ['toy-pill', tone !== 'white' && `toy-pill--${tone}`, className].filter(Boolean).join(' ');
  return <span className={cls} {...rest} />;
}
