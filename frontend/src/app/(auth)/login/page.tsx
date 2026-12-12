"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Phone, AtSign } from "lucide-react";

import { useAuthStore } from "@/store/authStore";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"phone" | "username">("phone");
  const [identifier, setIdentifier] = useState("");
  const [isNavigating, setIsNavigating] = useState(false);

  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const requestOtp = useAuthStore((s) => s.requestOtp);
  const clearError = useAuthStore((s) => s.clearError);

  useEffect(() => {
    void hydrateSession();
    router.prefetch("/verify");
  }, [hydrateSession, router]);

  useEffect(() => {
    if (isHydrated && token && user) {
      router.replace(user.display_name.trim() ? "/chats" : "/setup");
    }
  }, [isHydrated, token, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = identifier.trim();
    if (!cleaned) return;

    const payload =
      mode === "phone"
        ? { phone_number: cleaned }
        : { username: cleaned.replace(/^@/, "") };

    const ok = await requestOtp(payload);
    if (ok) {
      setIsNavigating(true);
      router.push("/verify");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Sign in to Signal</h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter your phone number or username to get a mock OTP.
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("phone");
              setIdentifier("");
              clearError();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${
              mode === "phone"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Phone className="h-4 w-4" />
            Phone
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("username");
              setIdentifier("");
              clearError();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${
              mode === "username"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <AtSign className="h-4 w-4" />
            Username
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {mode === "phone" ? "Phone Number" : "Username"}
            </label>
            <input
              type="text"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (error) clearError();
              }}
              placeholder={mode === "phone" ? "+911234567890" : "aryan"}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              required
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
          )}

          <button
            type="submit"
            disabled={isLoading || isNavigating || !identifier.trim()}
            className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading || isNavigating ? "Sending OTP..." : "Continue"}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode("phone");
              setIdentifier("+911234567890");
              clearError();
            }}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Fill Demo Account (+911234567890)
          </button>
        </div>
      </div>
    </main>
  );
}
