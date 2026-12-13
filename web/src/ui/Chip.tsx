import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  active?: boolean;
  icon?: IconName;
  children?: ReactNode;
}

/** Tappable rounded chip (effect chips, category chips, agent chips). `active` = selected. */
export function Chip({ active, icon, className, children, type = 'button', ...rest }: ChipProps) {
  const cls = ['toy-chip', active && 'toy-chip--active', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={cls} aria-pressed={active} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}
