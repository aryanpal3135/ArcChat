"use client";

import { useEffect, useState } from "react";
import { Search, UserPlus, Users } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ModalShell } from "@/components/modals/ModalShell";
import { ApiError } from "@/lib/api";
import { getDisplayName } from "@/lib/format";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { User } from "@/types";

export function NewChatModal() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const contacts = useChatStore((s) => s.contacts);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const startDirectChat = useChatStore((s) => s.startDirectChat);
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const addToast = useUiStore((s) => s.addToast);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const users = await searchUsers(trimmed);
        setResults(users);
      } catch {
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, searchUsers]);

  async function handleSelectUser(userId: number) {
    try {
      await startDirectChat(userId);
      closeModal();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not open chat";
      addToast(msg, "error");
    }
  }

  const displayList: User[] = query.trim()
    ? results
    : contacts.map((c) => c.contact_user);

  return (
    <ModalShell title="New Message" onClose={closeModal}>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => openModal("new-group")}
          className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition hover:opacity-85"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-sidebar)",
          }}
        >
          <Users className="h-4 w-4" style={{ color: "var(--accent-blue)" }} />
          New group
        </button>

        <button
          type="button"
          onClick={() => openModal("add-contact")}
          className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition hover:opacity-85"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-sidebar)",
          }}
        >
          <UserPlus className="h-4 w-4" style={{ color: "var(--accent-blue)" }} />
          Add contact
        </button>
      </div>

      <div
        className="mb-3 flex items-center gap-2 rounded-xl px-3 py-2"
        style={{ backgroundColor: "var(--bg-input)" }}
      >
        <Search className="h-4 w-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, @username, or phone"
          className="w-full bg-transparent text-sm outline-none"
        />
      </div>

      <p
        className="mb-2 text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: "var(--text-secondary)" }}
      >
        {query.trim() ? "Search results" : "Saved contacts"}
      </p>

      {isSearching ? (
        <p className="py-6 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
          Searching...
        </p>
      ) : displayList.length === 0 ? (
        <p className="py-6 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
          {query.trim() ? "No matching users found." : "No saved contacts yet."}
        </p>
      ) : (
        <div className="space-y-1">
          {displayList.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => void handleSelectUser(u.id)}
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:opacity-85"
              style={{ backgroundColor: "transparent" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <Avatar
                name={getDisplayName(u)}
                color={u.avatar_color}
                imageUrl={u.avatar_url}
                size="md"
                isOnline={u.is_online}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{getDisplayName(u)}</p>
                <p className="truncate text-xs" style={{ color: "var(--text-secondary)" }}>
                  {u.username ? `@${u.username}` : u.phone_number}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </ModalShell>
  );
}
