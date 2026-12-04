"use client";

import { useEffect, useRef, type RefObject } from "react";

type ModalKeyboardOptions = {
  open: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onEscape: () => void;
  closeOnEscape?: boolean;
};

export function useModalKeyboard({ open, dialogRef, initialFocusRef, returnFocusRef, onEscape, closeOnEscape = true }: ModalKeyboardOptions) {
  const onEscapeRef = useRef(onEscape);
  const closeOnEscapeRef = useRef(closeOnEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
    closeOnEscapeRef.current = closeOnEscape;
  }, [closeOnEscape, onEscape]);

  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (!open || !dialogElement) return;
    const dialog = dialogElement as HTMLElement;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const requestedReturnTarget = returnFocusRef?.current ?? null;
    document.body.style.overflow = "hidden";
    (initialFocusRef?.current ?? dialog).focus();

    function handleModalKeys(event: KeyboardEvent) {
      const eventDialog = event.target instanceof Element
        ? event.target.closest('[role="dialog"][aria-modal="true"]')
        : null;
      if (eventDialog && eventDialog !== dialog) return;
      if (event.key === "Escape" && closeOnEscapeRef.current) {
        event.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const isOutsideDialog = !dialog.contains(activeElement);
      if (event.shiftKey && (activeElement === first || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleModalKeys);
    return () => {
      window.removeEventListener("keydown", handleModalKeys);
      document.body.style.overflow = previousOverflow;
      const returnTarget = requestedReturnTarget?.isConnected ? requestedReturnTarget : previouslyFocused;
      if (returnTarget?.isConnected) returnTarget.focus();
    };
  }, [dialogRef, initialFocusRef, open, returnFocusRef]);
}
