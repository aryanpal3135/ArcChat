"use client";

import Link from "next/link";
import {
  CircleDot,
  LogOut,
  MessageCircle,
  Moon,
  Phone,
  Settings,
  Sun,
} from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";

export function AppRail() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const socketStatus = useUiStore((s) => s.socketStatus);
  const openModal = useUiStore((s) => s.openModal);

  if (!user) return null;

  return (
    <aside
      aria-label="Primary navigation"
      className="hidden h-full w-16 shrink-0 flex-col items-center justify-between border-r py-4 md:flex"
      style={{
        backgroundColor: "var(--bg-rail)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex flex-col items-center gap-5">
        <Link href="/settings" title={`${getDisplayName(user)} (${socketStatus})`}>
          <Avatar
            name={getDisplayName(user)}
            color={user.avatar_color}
            imageUrl={user.avatar_url}
            size="md"
            isOnline={socketStatus === "connected"}
          />
        </Link>

        <nav className="flex flex-col items-center gap-2">
          <Link
            href="/chats"
            title="Chats"
            className="flex h-10 w-10 items-center justify-center rounded-xl transition"
            style={{
              backgroundColor: "var(--bg-selected)",
              color: "var(--accent-blue)",
            }}
          >
            <MessageCircle className="h-5 w-5" />
          </Link>

          <button
            type="button"
            title="Calls"
            onClick={() =>
              openModal(
                "coming-soon",
                "Voice & Video Calls",
                "Encrypted voice and video calling is simulated as Coming Soon in this web prototype."
              )
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <Phone className="h-5 w-5" />
          </button>

          <button
            type="button"
            title="Stories"
            onClick={() =>
              openModal(
                "coming-soon",
                "Stories",
                "24-hour encrypted Stories will be available here in a future release."
              )
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <CircleDot className="h-5 w-5" />
          </button>
        </nav>
      </div>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          title={theme === "light" ? "Switch to Dark mode" : "Switch to Light mode"}
          onClick={toggleTheme}
          className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          {theme === "light" ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
        </button>

        <Link
          href="/settings"
          title="Settings"
          className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          <Settings className="h-5 w-5" />
        </Link>

        <button
          type="button"
          title="Sign out"
          onClick={logout}
          className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          <LogOut className="h-5 w-5" />
        </button>
      </div>
    </aside>
  );
}
