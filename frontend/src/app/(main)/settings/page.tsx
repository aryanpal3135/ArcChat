"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  Laptop,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sun,
} from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ComingSoonModal } from "@/components/modals/ComingSoonModal";
import { getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const logout = useAuthStore((s) => s.logout);
  const isLoading = useAuthStore((s) => s.isLoading);

  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const activeModal = useUiStore((s) => s.activeModal);
  const openModal = useUiStore((s) => s.openModal);
  const addToast = useUiStore((s) => s.addToast);

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [about, setAbout] = useState(user?.about ?? "");

  // UI-only placeholder preferences matching Signal's Settings screen
  const [readReceiptsPref, setReadReceiptsPref] = useState(true);
  const [typingPref, setTypingPref] = useState(true);
  const [soundPref, setSoundPref] = useState(true);
  const [previewPref, setPreviewPref] = useState(true);

  if (!user) return null;

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    const ok = await updateProfile({
      display_name: displayName.trim(),
      about: about.trim(),
    });
    if (ok) {
      addToast("Profile saved", "success");
    }
  }

  return (
    <main
      data-theme={theme}
      className="min-h-screen px-4 py-6 sm:px-8"
      style={{
        backgroundColor: "var(--bg-app)",
        color: "var(--text-primary)",
      }}
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <Link
            href="/chats"
            className="flex h-9 w-9 items-center justify-center rounded-full transition hover:opacity-75"
            style={{ backgroundColor: "var(--bg-sidebar)" }}
            aria-label="Back to chats"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-xl font-bold">Settings</h1>
        </div>

        {/* Profile card */}
        <section
          className="mb-5 rounded-2xl border p-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-4 flex items-center gap-4">
            <Avatar
              name={getDisplayName(user)}
              color={user.avatar_color}
              imageUrl={user.avatar_url}
              size="xl"
            />
            <div>
              <h2 className="text-lg font-semibold">{getDisplayName(user)}</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {user.phone_number || `@${user.username}`}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div>
              <label
                className="mb-1 block text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: "var(--bg-input)",
                  borderColor: "var(--border-subtle)",
                }}
                required
              />
            </div>

            <div>
              <label
                className="mb-1 block text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                About
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: "var(--bg-input)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !displayName.trim()}
              className="rounded-xl px-4 py-2 text-sm font-medium text-white transition disabled:opacity-50"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              {isLoading ? "Saving..." : "Update Profile"}
            </button>
          </form>
        </section>

        {/* Linked Devices (Coming Soon) */}
        <section
          className="mb-5 rounded-2xl border p-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() =>
              openModal(
                "coming-soon",
                "Linked Devices",
                "Multi-device QR linking is simulated as Coming Soon in this web app."
              )
            }
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <Laptop className="h-5 w-5" style={{ color: "var(--text-secondary)" }} />
              <div>
                <p className="text-sm font-semibold">Linked Devices</p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Manage desktop and mobile sessions
                </p>
              </div>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--bg-divider-pill)",
                color: "var(--text-secondary)",
              }}
            >
              Coming Soon
            </span>
          </button>
        </section>

        {/* Appearance */}
        <section
          className="mb-5 rounded-2xl border p-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-3 flex items-center gap-2">
            {theme === "light" ? (
              <Sun className="h-4.5 w-4.5" style={{ color: "var(--accent-blue)" }} />
            ) : (
              <Moon className="h-4.5 w-4.5" style={{ color: "var(--accent-blue)" }} />
            )}
            <h3 className="text-sm font-semibold">Appearance</h3>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className="rounded-xl border py-2.5 text-sm font-medium capitalize transition"
                style={{
                  backgroundColor:
                    theme === mode ? "var(--bg-selected)" : "var(--bg-sidebar)",
                  borderColor:
                    theme === mode ? "var(--accent-blue)" : "var(--border-subtle)",
                  color:
                    theme === mode ? "var(--accent-blue)" : "var(--text-primary)",
                }}
              >
                {mode} Theme
              </button>
            ))}
          </div>
        </section>

        {/* Privacy placeholder */}
        <section
          className="mb-5 space-y-3 rounded-2xl border p-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4.5 w-4.5" style={{ color: "var(--text-secondary)" }} />
            <h3 className="text-sm font-semibold">Privacy</h3>
          </div>

          <label className="flex cursor-pointer items-center justify-between text-sm">
            <div>
              <p className="font-medium">Read receipts</p>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Show when you have read messages
              </p>
            </div>
            <input
              type="checkbox"
              checked={readReceiptsPref}
              onChange={(e) => setReadReceiptsPref(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-sm">
            <div>
              <p className="font-medium">Typing indicators</p>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Share live typing status in chats
              </p>
            </div>
            <input
              type="checkbox"
              checked={typingPref}
              onChange={(e) => setTypingPref(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
        </section>

        {/* Notifications placeholder */}
        <section
          className="mb-5 space-y-3 rounded-2xl border p-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5" style={{ color: "var(--text-secondary)" }} />
            <h3 className="text-sm font-semibold">Notifications</h3>
          </div>

          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Message notification sounds</span>
            <input
              type="checkbox"
              checked={soundPref}
              onChange={(e) => setSoundPref(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Show message previews</span>
            <input
              type="checkbox"
              checked={previewPref}
              onChange={(e) => setPreviewPref(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
        </section>

        <div className="flex items-center justify-between">
          <div
            className="inline-flex items-center gap-1.5 text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>Shortcuts: Ctrl+K search · Esc back · Alt+↑/↓ switch chats</span>
          </div>

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </div>

      {activeModal === "coming-soon" && <ComingSoonModal />}
    </main>
  );
}
