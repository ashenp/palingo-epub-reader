import { describe, expect, it } from 'vitest';
import { isTopWindow } from './frame-guard';

describe('top-window guard', () => {
  it('is true for the top window and false in a frame', () => {
    expect(isTopWindow(window)).toBe(true);
    const parent = {} as Window;
    expect(isTopWindow({ top: parent, self: window })).toBe(false);
  });

  it('is false when the comparison throws', () => {
    const win = {
      get top(): Window {
        throw new DOMException('Blocked a frame', 'SecurityError');
      },
      self: window,
    } as Pick<Window, 'top' | 'self'>;
    expect(isTopWindow(win)).toBe(false);
  });
});
