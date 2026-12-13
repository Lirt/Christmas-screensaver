// Copy to the clipboard in a way that also works on iOS Safari (TECH-PLAN step 12).
import { useEditor } from '../editorStore';

/** Old-school copy through a temporary textarea (works inside a tap handler on iOS and over plain http). */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.setAttribute('aria-hidden', 'true');
  // .ed-root disables text selection, which breaks the selection on iOS: force it back on for this element.
  ta.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;user-select:text;-webkit-user-select:text;pointer-events:none';
  document.body.appendChild(ta);
  const prev = document.activeElement as HTMLElement | null;
  let ok = false;
  try {
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  prev?.focus?.({ preventScroll: true });
  return ok;
}

/** Copies text. Returns true on success. Does not toast. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea
  }
  return legacyCopy(text);
}

/**
 * Copies text that is still being fetched. Safari only allows a clipboard write inside the tap, so the pending text is
 * handed over as a promise in a ClipboardItem. Falls back to awaiting the text first (fine on Chrome/Firefox).
 */
export async function copyLazy(pending: Promise<string>): Promise<boolean> {
  const CI = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  if (CI && navigator.clipboard?.write && window.isSecureContext) {
    try {
      await navigator.clipboard.write([new CI({ 'text/plain': pending.then((t) => new Blob([t], { type: 'text/plain' })) })]);
      return true;
    } catch {
      // not allowed or not supported: try the plain way
    }
  }
  return copyText(await pending);
}

/** Copy + toast. */
export async function copyWithToast(text: string, what: string): Promise<boolean> {
  const ok = await copyText(text);
  useEditor.getState().showToast(ok ? `${what} copied` : 'Could not copy. Select the text and copy it by hand.');
  return ok;
}
