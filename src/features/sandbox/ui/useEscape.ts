import { useEffect } from 'preact/hooks';

/** While `open`, Escape closes the panel and gives focus back to the button that opened it. */
export function useEscape(
  open: boolean,
  setOpen: (v: boolean) => void,
  opener: { current: HTMLButtonElement | null },
): void {
  // Registered while it is open only.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return;
      }
      setOpen(false);
      opener.current?.focus();
    };
    if (open) {
      globalThis.addEventListener('keydown', onKey);
    }
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen, opener]);
}
