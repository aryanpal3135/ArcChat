import { create } from "zustand";

import type { Message, ModalType, SocketConnectionStatus, ToastItem } from "@/types";

const THEME_STORAGE_KEY = "signal_theme";

function getInitialTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === "dark" ? "dark" : "light";
}

interface UiState {
  activeModal: ModalType;
  comingSoonTitle: string | null;
  comingSoonDescription: string | null;
  inspectedMessage: Message | null;
  forwardMessage: Message | null;
  deletingMessage: Message | null;
  toasts: ToastItem[];
  searchQuery: string;
  unreadOnly: boolean;
  theme: "light" | "dark";
  socketStatus: SocketConnectionStatus;
  openModal: (modal: ModalType, comingSoonTitle?: string, comingSoonDescription?: string) => void;
  openMessageInfo: (message: Message) => void;
  openForwardMessage: (message: Message) => void;
  openDeleteMessage: (message: Message) => void;
  closeModal: () => void;
  addToast: (message: string, variant?: ToastItem["variant"]) => void;
  removeToast: (id: string) => void;
  setSearchQuery: (query: string) => void;
  toggleUnreadOnly: () => void;
  hydrateTheme: () => void;
  toggleTheme: () => void;
  setTheme: (theme: "light" | "dark") => void;
  setSocketStatus: (status: SocketConnectionStatus) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeModal: null,
  comingSoonTitle: null,
  comingSoonDescription: null,
  inspectedMessage: null,
  forwardMessage: null,
  deletingMessage: null,
  toasts: [],
  searchQuery: "",
  unreadOnly: false,
  theme: "light",
  socketStatus: "disconnected",

  openModal: (modal, comingSoonTitle, comingSoonDescription) =>
    set({
      activeModal: modal,
      comingSoonTitle: comingSoonTitle ?? null,
      comingSoonDescription: comingSoonDescription ?? null,
    }),

  openMessageInfo: (message) =>
    set({
      activeModal: "message-info",
      inspectedMessage: message,
    }),

  openForwardMessage: (message) =>
    set({
      activeModal: "forward-message",
      forwardMessage: message,
    }),

  openDeleteMessage: (message) =>
    set({
      activeModal: "delete-message",
      deletingMessage: message,
    }),

  closeModal: () =>
    set({
      activeModal: null,
      comingSoonTitle: null,
      comingSoonDescription: null,
      inspectedMessage: null,
      forwardMessage: null,
      deletingMessage: null,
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
  toggleUnreadOnly: () => set((state) => ({ unreadOnly: !state.unreadOnly })),
  hydrateTheme: () => set({ theme: getInitialTheme() }),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "light" ? "dark" : "light";
      if (typeof window !== "undefined") {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      }
      return { theme: next };
    }),
  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    set({ theme });
  },
  setSocketStatus: (socketStatus) => set({ socketStatus }),
}));
