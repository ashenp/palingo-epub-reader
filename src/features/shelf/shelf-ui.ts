import { create } from 'zustand';

export type ShelfDialog = { kind: 'details' | 'remove' | 'export'; bookId: string } | null;

interface ShelfUiState {
  dialog: ShelfDialog;
  show: (dialog: ShelfDialog) => void;
}

/** Which shelf dialog is open. */
export const useShelfUi = create<ShelfUiState>((set) => ({
  dialog: null,
  show: (dialog) => set({ dialog }),
}));
