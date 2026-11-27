import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export function renderLessonVisual(
  visual: ReactNode,
  target?: HTMLElement | null,
): ReactNode {
  return target ? createPortal(visual, target) : visual;
}
