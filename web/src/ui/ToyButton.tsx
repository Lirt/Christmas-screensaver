import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type ToyVariant = 'red' | 'yellow' | 'green' | 'green-dark' | 'white' | 'disabled';
export type ToySize = 'sm' | 'md' | 'lg';

export interface ToyButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ToyVariant;
  size?: ToySize;
  /** Leading icon. */
  icon?: IconName;
  /** Square icon-only button; pass the label as aria-label. */
  iconOnly?: boolean;
  /** Full width. */
  block?: boolean;
  /** Use the darker wall shadow (on the blue wall background). */
  onWall?: boolean;
  children?: ReactNode;
}

/** Solid toy button: no border, hard bottom shadow, presses down. */
export function ToyButton({
  variant = 'red',
  size = 'md',
  icon,
  iconOnly,
  block,
  onWall,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ToyButtonProps) {
  const cls = [
    'toy-btn',
    `toy-btn--${variant}`,
    size !== 'md' && `toy-btn--${size}`,
    iconOnly && 'toy-btn--icon',
    block && 'toy-btn--block',
    onWall && variant === 'white' && 'toy-btn--wall-shadow',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={cls} disabled={disabled || variant === 'disabled'} {...rest}>
      {icon && <Icon name={icon} size={size === 'lg' ? 26 : size === 'sm' ? 18 : 22} />}
      {children}
    </button>
  );
}
