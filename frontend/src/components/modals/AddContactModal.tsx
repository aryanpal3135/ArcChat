"use client";

import { FormEvent, useState } from "react";
import { MessageSquare, Trash2, UserPlus } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ModalShell } from "@/components/modals/ModalShell";
import { ApiError } from "@/lib/api";
import { getDisplayName } from "@/lib/format";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export function AddContactModal() {
  const [identifier, setIdentifier] = useState("");
  const [nickname, setNickname] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const contacts = useChatStore((s) => s.contacts);
  const addContact = useChatStore((s) => s.addContact);
  const removeContact = useChatStore((s) => s.removeContact);
  const startDirectChat = useChatStore((s) => s.startDirectChat);
  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = identifier.trim();
    if (!cleaned) return;

    setIsSaving(true);
    try {
      const looksLikePhone = /^[+\d][\d\s-]{4,}$/.test(cleaned);
      const payload = looksLikePhone
        ? { phone_number: cleaned, nickname: nickname.trim() || undefined }
        : {
            username: cleaned.replace(/^@/, ""),
            nickname: nickname.trim() || undefined,
          };

      const created = await addContact(payload);
      addToast(`Added ${getDisplayName(created.contact_user)} to contacts`, "success");
      setIdentifier("");
      setNickname("");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not add contact";
      addToast(msg, "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemove(contactId: number, label: string) {
    try {
      await removeContact(contactId);
      addToast(`Removed ${label}`, "info");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not remove contact";
      addToast(msg, "error");
    }
  }

  return (
    <ModalShell title="Contacts" onClose={closeModal}>
      <form onSubmit={handleSubmit} className="mb-5 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Phone number or @username
          </label>
          <input
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="+919855566677 or dev"
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-subtle)",
            }}
            required
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Nickname (optional)
          </label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Friend's nickname"
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-subtle)",
            }}
          />
        </div>

        <button
          type="submit"
          disabled={isSaving || !identifier.trim()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-medium text-white transition disabled:opacity-50"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <UserPlus className="h-4 w-4" />
          {isSaving ? "Adding..." : "Add Contact"}
        </button>
      </form>

      <p
        className="mb-2 text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: "var(--text-secondary)" }}
      >
        Saved contacts ({contacts.length})
      </p>

      {contacts.length === 0 ? (
        <p className="py-4 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
          No contacts saved yet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {contacts.map((c) => {
            const label = c.nickname || getDisplayName(c.contact_user);
            return (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-xl px-2.5 py-2"
                style={{ backgroundColor: "var(--bg-sidebar)" }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar
                    name={label}
                    color={c.contact_user.avatar_color}
                    imageUrl={c.contact_user.avatar_url}
                    size="sm"
                    isOnline={c.contact_user.is_online}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{label}</p>
                    <p className="truncate text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {c.contact_user.phone_number || `@${c.contact_user.username}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Message"
                    onClick={async () => {
                      try {
                        await startDirectChat(c.contact_user_id);
                        closeModal();
                      } catch (err) {
                        addToast(
                          err instanceof ApiError ? err.message : "Could not open chat",
                          "error"
                        );
                      }
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:opacity-75"
                    style={{ color: "var(--accent-blue)" }}
                  >
                    <MessageSquare className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Remove contact"
                    onClick={() => void handleRemove(c.id, label)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:opacity-75"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
}
