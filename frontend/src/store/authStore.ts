import { create } from "zustand";

import { ApiError, authApi, getSavedToken, saveToken } from "@/lib/api";
import { signalSocket } from "@/lib/socket";
import { useChatStore } from "@/store/chatStore";
import type { User } from "@/types";

interface PendingAuthTarget {
  phone_number?: string;
  username?: string;
}

const PENDING_TARGET_KEY = "signal_pending_auth_target";

function getSavedPendingTarget(): PendingAuthTarget | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_TARGET_KEY);
    return raw ? (JSON.parse(raw) as PendingAuthTarget) : null;
  } catch {
    return null;
  }
}

function savePendingTarget(target: PendingAuthTarget | null): void {
  if (typeof window === "undefined") return;
  if (target) {
    window.sessionStorage.setItem(PENDING_TARGET_KEY, JSON.stringify(target));
  } else {
    window.sessionStorage.removeItem(PENDING_TARGET_KEY);
  }
}

interface VerifyResult {
  ok: boolean;
  needsProfileSetup: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isHydrated: boolean;
  isLoading: boolean;
  error: string | null;
  pendingTarget: PendingAuthTarget | null;

  clearError: () => void;
  restorePendingTarget: () => void;
  requestOtp: (target: PendingAuthTarget) => Promise<boolean>;
  verifyOtp: (otp: string, overrideTarget?: PendingAuthTarget) => Promise<VerifyResult>;
  hydrateSession: () => Promise<void>;
  updateProfile: (payload: {
    display_name?: string;
    about?: string;
    username?: string | null;
    avatar_url?: string | null;
    avatar_color?: string;
  }) => Promise<boolean>;
  logout: () => void;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  isHydrated: false,
  isLoading: false,
  error: null,
  pendingTarget: null,

  clearError: () => set({ error: null }),

  restorePendingTarget: () => {
    if (!get().pendingTarget) {
      const saved = getSavedPendingTarget();
      if (saved) set({ pendingTarget: saved });
    }
  },

  requestOtp: async (target) => {
    set({ isLoading: true, error: null });
    try {
      await authApi.requestOtp(target);
      savePendingTarget(target);
      set({ pendingTarget: target, isLoading: false });
      return true;
    } catch (err) {
      set({ isLoading: false, error: extractErrorMessage(err) });
      return false;
    }
  },

  verifyOtp: async (otp, overrideTarget) => {
    const target = overrideTarget ?? get().pendingTarget ?? getSavedPendingTarget();
    if (!target || (!target.phone_number && !target.username)) {
      set({ error: "Please enter your phone number or username first." });
      return { ok: false, needsProfileSetup: false };
    }

    set({ isLoading: true, error: null });
    try {
      const result = await authApi.verifyOtp({ ...target, otp });
      saveToken(result.access_token);
      savePendingTarget(null);
      set({
        token: result.access_token,
        user: result.user,
        isHydrated: true,
        isLoading: false,
        pendingTarget: target,
      });
      const needsProfileSetup = result.is_new_user || !result.user.display_name.trim();
      return { ok: true, needsProfileSetup };
    } catch (err) {
      set({ isLoading: false, error: extractErrorMessage(err) });
      return { ok: false, needsProfileSetup: false };
    }
  },

  hydrateSession: async () => {
    const savedToken = getSavedToken();
    if (!savedToken) {
      set({ user: null, token: null, isHydrated: true });
      return;
    }

    try {
      const user = await authApi.getMe(savedToken);
      set({ user, token: savedToken, isHydrated: true, error: null });
    } catch {
      // Token expired or invalid -> clear storage so login guard redirects cleanly
      saveToken(null);
      set({ user: null, token: null, isHydrated: true });
    }
  },

  updateProfile: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const updated = await authApi.updateMe(payload);
      set({ user: updated, isLoading: false });
      return true;
    } catch (err) {
      set({ isLoading: false, error: extractErrorMessage(err) });
      return false;
    }
  },

  logout: () => {
    signalSocket.disconnect();
    useChatStore.getState().reset();
    saveToken(null);
    set({
      user: null,
      token: null,
      pendingTarget: null,
      error: null,
      isHydrated: true,
    });
  },
}));
