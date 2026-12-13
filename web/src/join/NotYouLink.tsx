import type { CSSProperties } from 'react';
import { useSession } from '../session';

export interface NotYouLinkProps {
  /** Link text. Default "Not you?" */
  label?: string;
  className?: string;
  'aria-label'?: string;
  style?: CSSProperties;
  /** Called after the session is cleared. */
  onSignedOut?: () => void;
}

/**
 * "Not you?": forgets this device's scene and goes back to the nickname screen (App shows JoinScreen
 * when there is no session). Place it in the editor's corner pill menu and on the base picker.
 */
export function NotYouLink({ label = 'Not you?', className, style, onSignedOut, 'aria-label': ariaLabel }: NotYouLinkProps) {
  const signOut = useSession((s) => s.signOut);
  return (
    <button
      type="button"
      className={['join-linkbtn', className].filter(Boolean).join(' ')}
      style={style}
      aria-label={ariaLabel}
      onClick={() => {
        signOut();
        onSignedOut?.();
      }}
    >
      {label}
    </button>
  );
}
