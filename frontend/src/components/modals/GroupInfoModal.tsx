"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Check,
  Edit3,
  LogOut,
  Search,
  Shield,
  ShieldOff,
  UserMinus,
  UserPlus,
} from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ModalShell } from "@/components/modals/ModalShell";
import { ApiError } from "@/lib/api";
import { getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { User } from "@/types";

export function GroupInfoModal() {
  const user = useAuthStore((s) => s.user);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const contacts = useChatStore((s) => s.contacts);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const renameGroup = useChatStore((s) => s.renameGroup);
  const addGroupMembers = useChatStore((s) => s.addGroupMembers);
  const removeOrLeaveMember = useChatStore((s) => s.removeOrLeaveMember);
  const setMemberRole = useChatStore((s) => s.setMemberRole);

  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);

  const group =
    activeConversationId !== null ? conversations[activeConversationId] : undefined;

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(group?.name ?? "");
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);

  useEffect(() => {
    setNameDraft(group?.name ?? "");
  }, [group?.name]);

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

  if (!user || !group || group.type !== "group") return null;

  const myMembership = group.members.find((m) => m.user_id === user.id);
  const isAdmin = myMembership?.role === "admin";
  const currentMemberIds = new Set(group.members.map((m) => m.user_id));

  const addCandidates = (
    query.trim() ? searchResults : contacts.map((c) => c.contact_user)
  ).filter((u) => !currentMemberIds.has(u.id));

  async function handleRename(e: FormEvent) {
    e.preventDefault();
    if (!group || !nameDraft.trim()) return;
    try {
      await renameGroup(group.id, nameDraft.trim());
      setIsEditingName(false);
      addToast("Group name updated", "success");
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : "Failed to rename group", "error");
    }
  }

  async function handleAddMember(uid: number, label: string) {
    if (!group) return;
    try {
      await addGroupMembers(group.id, [uid]);
      addToast(`Added ${label}`, "success");
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : "Failed to add member", "error");
    }
  }

  async function handleToggleAdmin(uid: number, currentRole: "admin" | "member") {
    if (!group) return;
    const nextRole = currentRole === "admin" ? "member" : "admin";
    try {
      await setMemberRole(group.id, uid, nextRole);
      addToast(nextRole === "admin" ? "Promoted to admin" : "Removed admin role", "info");
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : "Failed to update role", "error");
    }
  }

  async function handleRemoveOrLeave(uid: number, label: string, isSelf: boolean) {
    if (!group) return;
    try {
      await removeOrLeaveMember(group.id, uid);
      addToast(isSelf ? `Left "${group.name}"` : `Removed ${label}`, "info");
      if (isSelf) closeModal();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : "Action failed", "error");
    }
  }

  return (
    <ModalShell title="Group Info" onClose={closeModal}>
      {/* Group header & rename */}
      <div className="mb-5 flex flex-col items-center text-center">
        <Avatar name={group.name || "Group"} color="indigo" size="xl" />

        {isEditingName ? (
          <form onSubmit={handleRename} className="mt-3 flex w-full items-center gap-2">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="flex-1 rounded-xl border px-3 py-1.5 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-subtle)",
              }}
              required
            />
            <button
              type="submit"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              <Check className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <div className="mt-3 flex items-center gap-2">
            <h4 className="text-lg font-semibold">{group.name}</h4>
            {isAdmin && (
              <button
                type="button"
                title="Rename group"
                onClick={() => setIsEditingName(true)}
                className="rounded-lg p-1 hover:opacity-75"
                style={{ color: "var(--text-secondary)" }}
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          {group.members.length} members
        </p>
      </div>

      {/* Add member section (admins only) */}
      {isAdmin && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setShowAddPicker((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition hover:opacity-85"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-sidebar)",
              color: "var(--accent-blue)",
            }}
          >
            <UserPlus className="h-4 w-4" />
            {showAddPicker ? "Hide Add Members" : "Add Members"}
          </button>

          {showAddPicker && (
            <div
              className="mt-2 rounded-xl border p-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div
                className="mb-2 flex items-center gap-2 rounded-lg px-2.5 py-1.5"
                style={{ backgroundColor: "var(--bg-input)" }}
              >
                <Search className="h-3.5 w-3.5" style={{ color: "var(--text-secondary)" }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search user to add"
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>

              {addCandidates.length === 0 ? (
                <p className="py-2 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
                  No users available to add.
                </p>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {addCandidates.map((u) => {
                    const label = getDisplayName(u);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between rounded-lg px-2 py-1.5"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Avatar name={label} color={u.avatar_color} size="sm" />
                          <span className="truncate text-xs font-medium">{label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAddMember(u.id, label)}
                          className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                          style={{ backgroundColor: "var(--accent-blue)" }}
                        >
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Member list */}
      <p
        className="mb-2 text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: "var(--text-secondary)" }}
      >
        Members
      </p>

      <div className="space-y-1.5">
        {group.members.map((m) => {
          const isMe = m.user_id === user.id;
          const label = getDisplayName(m.user);
          return (
            <div
              key={m.user_id}
              className="flex items-center justify-between rounded-xl px-2.5 py-2"
              style={{ backgroundColor: "var(--bg-sidebar)" }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar
                  name={label}
                  color={m.user.avatar_color}
                  imageUrl={m.user.avatar_url}
                  size="sm"
                  isOnline={m.user.is_online}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">
                      {isMe ? `${label} (You)` : label}
                    </span>
                    {m.role === "admin" && (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: "var(--bg-selected)",
                          color: "var(--accent-blue)",
                        }}
                      >
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {m.user.username ? `@${m.user.username}` : m.user.phone_number}
                  </p>
                </div>
              </div>

              {isAdmin && !isMe && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title={m.role === "admin" ? "Remove admin" : "Make admin"}
                    onClick={() => void handleToggleAdmin(m.user_id, m.role)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg hover:opacity-75"
                    style={{ color: "var(--accent-blue)" }}
                  >
                    {m.role === "admin" ? (
                      <ShieldOff className="h-3.5 w-3.5" />
                    ) : (
                      <Shield className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Remove from group"
                    onClick={() => void handleRemoveOrLeave(m.user_id, label, false)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-red-500 hover:opacity-75"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Leave group */}
      <button
        type="button"
        onClick={() => void handleRemoveOrLeave(user.id, getDisplayName(user), true)}
        className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
      >
        <LogOut className="h-4 w-4" />
        Leave Group
      </button>
    </ModalShell>
  );
}
