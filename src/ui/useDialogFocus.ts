import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The dialogs open now, the one on top last: the keys are for that one.
const open: object[] = [];

/** A dialog is open: Esc is for it, not for the page or the card under it. */
export const dialogOpen = (): boolean => open.length > 0;

/**
 * The focus of a dialog: it moves in once, on open, and only when nothing
 * inside already has it (an autoFocus field keeps it); Tab stays inside;
 * closing gives it back to what had it before. Esc closes, unless the dialog
 * must be answered. The parent re-renders often (party, position, timers) and
 * passes a new onClose each time: that must never steal the focus from a field
 * being typed in.
 */
export function useDialogFocus(cardRef: RefObject<HTMLElement | null>, onClose: () => void, dismissable = true): void {
  const closeRef = useRef(onClose);
  const dismissRef = useRef(dismissable);
  useEffect(() => {
    closeRef.current = onClose;
    dismissRef.current = dismissable;
  }, [onClose, dismissable]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const card = cardRef.current;
    const me = {};
    open.push(me);
    if (card && !card.contains(document.activeElement)) card.focus();
    const onKey = (e: KeyboardEvent) => {
      if (open.at(-1) !== me) return;
      if (e.key === 'Escape' && dismissRef.current) {
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !card) return;
      const items = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
      if (opener?.isConnected) opener.focus();
    };
  }, [cardRef]);
}
