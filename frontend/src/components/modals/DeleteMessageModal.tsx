"use client";

import { Trash2 } from "lucide-react";

import { ModalShell } from "@/components/modals/ModalShell";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export function DeleteMessageModal() {
  const user = useAuthStore((s) => s.user);
  const message = useUiStore((s) => s.deletingMessage);
  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);
  const deleteMessage = useChatStore((s) => s.deleteMessage);

  if (!user || !message) return null;

  const canDeleteForEveryone =
    message.sender_id === user.id &&
    message.type === "text" &&
    !message.isOptimistic &&
    !message.is_deleted;

  function handleDelete(forEveryone: boolean) {
    if (!message) return;
    deleteMessage(message.id, forEveryone);
    addToast(
      forEveryone ? "Message deleted for everyone" : "Message deleted for you",
      "info"
    );
    closeModal();
  }

  return (
    <ModalShell title="Delete Message" onClose={closeModal}>
      <p className="mb-4 text-sm" style={{ color: "var(--text-secondary)" }}>
        Choose how you want to delete this message:
      </p>

      <div
        className="mb-5 rounded-xl p-3 text-xs"
        style={{ backgroundColor: "var(--bg-sidebar)" }}
      >
        <p className="truncate font-medium">
          {message.body || message.attachment_name || "Attachment"}
        </p>
      </div>

      <div className="space-y-2">
        {canDeleteForEveryone && (
          <button
            type="button"
            onClick={() => handleDelete(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-medium text-white transition hover:bg-red-700"
          >
            <Trash2 className="h-4 w-4" />
            Delete for everyone
          </button>
        )}

        <button
          type="button"
          onClick={() => handleDelete(false)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
        >
          <Trash2 className="h-4 w-4" />
          Delete for me
        </button>

        <button
          type="button"
          onClick={closeModal}
          className="w-full rounded-xl py-2 text-sm font-medium transition hover:opacity-80"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            color: "var(--text-primary)",
          }}
        >
          Cancel
        </button>
      </div>
    </ModalShell>
  );
}
