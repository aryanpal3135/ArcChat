import { create } from "zustand";

import type { ModalType, SocketConnectionStatus, ToastItem } from "@/types";

interface UiState {
  activeModal: ModalType;
  comingSoonTitle: string | null;
  toasts: ToastItem[];
  searchQuery: string;
  socketStatus: SocketConnectionStatus;
  openModal: (modal: ModalType, comingSoonTitle?: string) => void;
  closeModal: () => void;
  addToast: (message: string, variant?: ToastItem["variant"]) => void;
  removeToast: (id: string) => void;
  setSearchQuery: (query: string) => void;
  setSocketStatus: (status: SocketConnectionStatus) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeModal: null,
  comingSoonTitle: null,
  toasts: [],
  searchQuery: "",
  socketStatus: "disconnected",

  openModal: (modal, comingSoonTitle) =>
    set({
      activeModal: modal,
      comingSoonTitle: comingSoonTitle ?? null,
    }),

  closeModal: () =>
    set({
      activeModal: null,
      comingSoonTitle: null,
    }),

  addToast: (message, variant = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts, { id, message, variant }],
    }));

    setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 3500);
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),
}));
