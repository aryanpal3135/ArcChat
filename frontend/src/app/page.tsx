"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

import { useAuthStore } from "@/store/authStore";

export default function HomePage() {
  const router = useRouter();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (!isHydrated) return;
    if (!token || !user) {
      router.replace("/login");
    } else if (!user.display_name.trim()) {
      router.replace("/setup");
    } else {
      router.replace("/chats");
    }
  }, [isHydrated, token, user, router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6">
      <div className="flex items-center gap-2 text-slate-600">
        <Lock className="h-5 w-5 text-blue-600" />
        <span className="text-sm font-medium">Loading Signal...</span>
      </div>
    </main>
  );
}
