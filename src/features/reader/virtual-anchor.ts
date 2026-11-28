import type { ScreenRect } from '../../engine/types';

/** A Radix virtual anchor for a rectangle in the book frame. */
export function virtualAnchor(rect: ScreenRect) {
  return {
    current: {
      getBoundingClientRect: () => new DOMRect(rect.left, rect.top, rect.width, rect.height),
    },
  };
}
