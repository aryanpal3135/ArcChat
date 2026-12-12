"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, Search, Users } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ModalShell } from "@/components/modals/ModalShell";
import { ApiError } from "@/lib/api";
import { getDisplayName } from "@/lib/format";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { User } from "@/types";

export function NewGroupModal() {
  const [groupName, setGroupName] = useState("");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  const contacts = useChatStore((s) => s.contacts);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const createGroup = useChatStore((s) => s.createGroup);
  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setSearchResults(await searchUsers(trimmed));
      } catch {
        setSearchResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, searchUsers]);

  function toggleMember(userId: number) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || selectedIds.length === 0) return;

    setIsCreating(true);
    try {
      const created = await createGroup(groupName.trim(), selectedIds);
      addToast(`Created group "${created.name}"`, "success");
      closeModal();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not create group";
      addToast(msg, "error");
    } finally {
      setIsCreating(false);
    }
  }

  const candidateUsers = query.trim()
    ? searchResults
    : contacts.map((c) => c.contact_user);

  return (
    <ModalShell title="New Group" onClose={closeModal}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Group Name
          </label>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Study Group"
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-subtle)",
            }}
            required
          />
        </div>

        <div
          className="flex items-center gap-2 rounded-xl px-3 py-2"
          style={{ backgroundColor: "var(--bg-input)" }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people to add"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <div className="max-h-56 space-y-1 overflow-y-auto">
          {candidateUsers.length === 0 ? (
            <p className="py-4 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
              No users found.
            </p>
          ) : (
            candidateUsers.map((u) => {
              const checked = selectedIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleMember(u.id)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition"
                  style={{
                    backgroundColor: checked ? "var(--bg-selected)" : "transparent",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      name={getDisplayName(u)}
                      color={u.avatar_color}
                      imageUrl={u.avatar_url}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{getDisplayName(u)}</p>
                      <p className="truncate text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        {u.username ? `@${u.username}` : u.phone_number}
                      </p>
                    </div>
                  </div>

                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: checked ? "var(--accent-blue)" : "transparent",
                      borderColor: checked ? "var(--accent-blue)" : "var(--border-subtle)",
                    }}
                  >
                    {checked && <Check className="h-3 w-3 text-white" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <button
          type="submit"
          disabled={isCreating || !groupName.trim() || selectedIds.length === 0}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium text-white transition disabled:opacity-50"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <Users className="h-4 w-4" />
          {isCreating
            ? "Creating..."
            : `Create Group (${selectedIds.length} selected)`}
        </button>
      </form>
    </ModalShell>
  );
}
