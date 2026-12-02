"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Renders children into the top bar's action slot (right side, before the avatar). */
export function TopbarPortal({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setEl(document.getElementById("topbar-actions"));
  }, []);
  return el ? createPortal(children, el) : null;
}
