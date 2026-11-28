/**
 * The reader runs only as the top window. The page CSP (`frame-ancestors`) already stops a web page
 * from framing the reader; this is the second guard in every browser (SPEC 4).
 */
export function isTopWindow(win: Pick<Window, 'top' | 'self'>): boolean {
  try {
    return win.top === win.self;
  } catch {
    // A cross-origin parent can make the comparison throw in some browsers: not the top window.
    return false;
  }
}
