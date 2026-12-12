"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Avatar } from "@/components/common/Avatar";
import { useAuthStore } from "@/store/authStore";

const AVATAR_COLORS = ["blue", "teal", "green", "indigo", "purple", "orange", "pink"];

const SWATCH_CLASSES: Record<string, string> = {
  blue: "bg-blue-600",
  teal: "bg-teal-600",
  green: "bg-emerald-600",
  indigo: "bg-indigo-600",
  purple: "bg-purple-600",
  orange: "bg-orange-500",
  pink: "bg-pink-600",
};

export default function ProfileSetupPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const updateProfile = useAuthStore((s) => s.updateProfile);

  const [displayName, setDisplayName] = useState("");
  const [about, setAbout] = useState("Hey there! I am using Signal.");
  const [avatarColor, setAvatarColor] = useState("blue");
  const [avatarUrl, setAvatarUrl] = useState("");

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (!isHydrated) return;
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    setDisplayName(user.display_name || "");
    setAbout(user.about || "Hey there! I am using Signal.");
    setAvatarColor(user.avatar_color || "blue");
    setAvatarUrl(user.avatar_url || "");
  }, [isHydrated, token, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;

    const ok = await updateProfile({
      display_name: displayName.trim(),
      about: about.trim(),
      avatar_color: avatarColor,
      avatar_url: avatarUrl.trim() || null,
    });
    if (ok) {
      router.replace("/chats");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Avatar
            name={displayName || user?.username || user?.phone_number || "S"}
            color={avatarColor}
            imageUrl={avatarUrl.trim() || null}
            size="xl"
          />
          <h1 className="mt-4 text-2xl font-semibold text-slate-900">Set up your profile</h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose how your name and avatar appear to contacts.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Display Name *
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Avatar Color
            </label>
            <div className="flex items-center gap-2.5">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  aria-label={`Select ${color} avatar color`}
                  className={`h-8 w-8 rounded-full transition ${SWATCH_CLASSES[color]} ${
                    avatarColor === color ? "ring-2 ring-slate-900 ring-offset-2" : "opacity-80 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Avatar URL (optional)
            </label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://example.com/avatar.png"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              About
            </label>
            <input
              type="text"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              maxLength={255}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
          )}

          <button
            type="submit"
            disabled={isLoading || !displayName.trim()}
            className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? "Saving..." : "Save & Continue"}
          </button>
        </form>
      </div>
    </main>
  );
}
