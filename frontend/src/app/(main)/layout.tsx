"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

import { useSocketConnection } from "@/hooks/useSocketConnection";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";

function SocketLifecycleBridge() {
  useSocketConnection();
  return null;
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const hydrateTheme = useUiStore((s) => s.hydrateTheme);

  useEffect(() => {
    hydrateTheme();
    void hydrateSession();
  }, [hydrateSession, hydrateTheme]);

  useEffect(() => {
    if (!isHydrated) return;
    if (!token || !user) {
      router.replace("/login");
    } else if (!user.display_name.trim()) {
      router.replace("/setup");
    }
  }, [isHydrated, token, user, router]);

  if (!isHydrated || !token || !user || !user.display_name.trim()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-slate-600">
          <Lock className="h-5 w-5 text-blue-600" />
          <span className="text-sm font-medium">Restoring session...</span>
        </div>
      </main>
    );
  }

  return (
    <>
      <SocketLifecycleBridge />
      {children}
    </>
  );
}
