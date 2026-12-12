"use client";

import { useState } from "react";
import { Check, Timer } from "lucide-react";

import { ModalShell } from "@/components/modals/ModalShell";
import { ApiError } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

const TIMER_OPTIONS: { label: string; seconds: number | null }[] = [
  { label: "Off", seconds: null },
  { label: "10 seconds", seconds: 10 },
  { label: "30 seconds", seconds: 30 },
  { label: "5 minutes", seconds: 300 },
  { label: "1 hour", seconds: 3600 },
  { label: "24 hours", seconds: 86400 },
];

export function DisappearingModal() {
  const user = useAuthStore((s) => s.user);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const setDisappearingTimer = useChatStore((s) => s.setDisappearingTimer);
  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);

  const [isSaving, setIsSaving] = useState(false);

  const conv =
    activeConversationId !== null ? conversations[activeConversationId] : undefined;
  if (!user || !conv) return null;

  const isGroup = conv.type === "group";
  const myRole = conv.members.find((m) => m.user_id === user.id)?.role;
  const canEdit = !isGroup || myRole === "admin";

  async function handleSelect(seconds: number | null, label: string) {
    if (!conv || !canEdit || isSaving) return;
    setIsSaving(true);
    try {
      await setDisappearingTimer(conv.id, seconds);
      addToast(
        seconds === null
          ? "Disappearing messages turned off"
          : `Disappearing messages set to ${label}`,
        "success"
      );
      closeModal();
    } catch (err) {
      addToast(
        err instanceof ApiError ? err.message : "Could not update timer",
        "error"
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalShell title="Disappearing Messages" onClose={closeModal}>
      <div className="mb-4 flex items-center gap-3 rounded-xl p-3" style={{ backgroundColor: "var(--bg-sidebar)" }}>
        <Timer className="h-5 w-5 shrink-0" style={{ color: "var(--accent-blue)" }} />
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          When enabled, new messages sent in this chat will automatically disappear after
          the selected duration.
        </p>
      </div>

      {!canEdit && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          Only group admins can change disappearing message timers.
        </p>
      )}

      <div className="space-y-1.5">
        {TIMER_OPTIONS.map((opt) => {
          const active = (conv.disappearing_seconds ?? null) === opt.seconds;
          return (
            <button
              key={opt.label}
              type="button"
              disabled={!canEdit || isSaving}
              onClick={() => void handleSelect(opt.seconds, opt.label)}
              className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                backgroundColor: active ? "var(--bg-selected)" : "var(--bg-sidebar)",
                color: active ? "var(--accent-blue)" : "var(--text-primary)",
              }}
            >
              <span>{opt.label}</span>
              {active && <Check className="h-4 w-4" />}
            </button>
          );
        })}
      </div>
    </ModalShell>
  );
}
