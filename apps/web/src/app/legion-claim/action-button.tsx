"use client";

import { type ReactNode, useRef } from "react";

/**
 * A button for use in the middle of a fight. It acts the moment it is touched,
 * by any finger: browsers only send `click` for the first finger on the screen,
 * so with a thumb on the joystick an ordinary button never heard the second one.
 * `off` greys it out but still swallows the touch, so it can't start the joystick.
 */
export function ActionButton({
  onPress,
  off = false,
  pressed,
  className = "",
  label,
  children,
}: {
  onPress: () => void;
  off?: boolean;
  /** For on/off buttons. */
  pressed?: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  const touched = useRef(false);
  return (
    <button
      type="button"
      aria-disabled={off}
      aria-pressed={pressed}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Keep focus off the button, or the space bar would press it again
        e.preventDefault();
        touched.current = true;
        if (!off) onPress();
      }}
      onClick={(e) => {
        // Keyboards and screen readers click without touching first
        const fromTouch = touched.current && e.detail > 0;
        touched.current = false;
        if (!fromTouch && !off) onPress();
      }}
      className={`pointer-events-auto touch-none select-none rounded-md font-semibold ring-1 transition-[filter,transform] [-webkit-touch-callout:none] active:scale-95 active:brightness-125 ${
        off ? "opacity-50" : "hover:brightness-110"
      } ${className}`}
    >
      {children}
    </button>
  );
}
