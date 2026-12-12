"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { useAuthStore } from "@/store/authStore";

export default function VerifyOtpPage() {
  const router = useRouter();
  const [otp, setOtp] = useState("");
  const [isRedirecting, setIsRedirecting] = useState(false);

  const pendingTarget = useAuthStore((s) => s.pendingTarget);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const clearError = useAuthStore((s) => s.clearError);
  const restorePendingTarget = useAuthStore((s) => s.restorePendingTarget);

  useEffect(() => {
    restorePendingTarget();
    router.prefetch("/chats");
    router.prefetch("/setup");
  }, [restorePendingTarget, router]);

  const targetLabel =
    pendingTarget?.phone_number ||
    (pendingTarget?.username ? `@${pendingTarget.username}` : null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!otp.trim() || isLoading || isRedirecting) return;

    const result = await verifyOtp(otp.trim());
    if (result.ok) {
      setIsRedirecting(true);
      router.replace(result.needsProfileSetup ? "/setup" : "/chats");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link
          href="/login"
          className="mb-5 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </Link>

        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Verify code</h1>
          <p className="mt-1 text-sm text-slate-500">
            {targetLabel
              ? `Enter the 6-digit code for ${targetLabel}.`
              : "No active login target found. Go back and enter your phone or username."}
          </p>
          <p className="mt-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
            Demo OTP: 123456
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Verification Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value);
                if (error) clearError();
              }}
              placeholder="123456"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-lg tracking-widest text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              required
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
          )}

          <button
            type="submit"
            disabled={isLoading || isRedirecting || !targetLabel || otp.trim().length < 4}
            className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRedirecting ? "Signing in..." : isLoading ? "Verifying..." : "Verify & Sign In"}
          </button>
        </form>
      </div>
    </main>
  );
}
