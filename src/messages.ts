/** Runtime message that the background sends when the toolbar button is clicked. */
export const FOCUS_READER_MESSAGE = 'palingo-epub-reader/focus-reader';

export interface FocusReaderMessage {
  type: typeof FOCUS_READER_MESSAGE;
}

export interface FocusReaderReply {
  focused: boolean;
}

export function isFocusReaderMessage(value: unknown): value is FocusReaderMessage {
  return typeof value === 'object' && value !== null && (value as { type?: unknown }).type === FOCUS_READER_MESSAGE;
}
