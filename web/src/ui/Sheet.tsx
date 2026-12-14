import { useEffect, type ReactNode } from 'react';

export interface SheetProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  /** Tapping the dimmed backdrop closes the sheet (default true). */
  dismissible?: boolean;
  /** Extra classes on the sheet and on the backdrop. */
  className?: string;
  backdropClassName?: string;
  children?: ReactNode;
}

/** Bottom sheet with a dimmed backdrop (join-the-team sheet, voting-is-open sheet, ...). */
export function Sheet({ open, onClose, title, dismissible = true, className, backdropClassName, children }: SheetProps) {
  useEffect(() => {
    if (!open || !onClose || !dismissible) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissible]);

  if (!open) return null;
  return (
    <div
      className={`toy-sheet-backdrop${backdropClassName ? ` ${backdropClassName}` : ''}`}
      onPointerDown={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`toy-sheet${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="toy-sheet__grip" />
        {title && <h2 className="toy-sheet__title">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
