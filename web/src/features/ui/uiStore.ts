import { create } from "zustand";

type UiState = {
  uploadOpen: boolean;
  openUpload: () => void;
  closeUpload: () => void;
};

export const useUiStore = create<UiState>((set) => ({
  uploadOpen: false,
  openUpload: () => set({ uploadOpen: true }),
  closeUpload: () => set({ uploadOpen: false }),
}));
