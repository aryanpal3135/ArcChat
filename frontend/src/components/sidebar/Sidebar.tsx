"use client";

import { Filter, Lock, PenSquare, Search, UserPlus, Users, X } from "lucide-react";

import { ChatListItem } from "@/components/sidebar/ChatListItem";
import { APP_NAME, getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations);
  const conversationOrder = useChatStore((s) => s.conversationOrder);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const typingByConversation = useChatStore((s) => s.typingByConversation);
  const presenceByUser = useChatStore((s) => s.presenceByUser);
  const isLoadingConversations = useChatStore((s) => s.isLoadingConversations);
  const setActiveConversation = useChatStore((s) => s.setActiveConversation);

  const searchQuery = useUiStore((s) => s.searchQuery);
  const setSearchQuery = useUiStore((s) => s.setSearchQuery);
  const unreadOnly = useUiStore((s) => s.unreadOnly);
  const toggleUnreadOnly = useUiStore((s) => s.toggleUnreadOnly);
  const openModal = useUiStore((s) => s.openModal);

  if (!user) return null;

  const query = searchQuery.trim().toLowerCase();
  const visibleIds = conversationOrder.filter((id) => {
    const conv = conversations[id];
    if (!conv) return false;
    if (unreadOnly && conv.unread_count === 0) return false;
    if (!query) return true;

    const title =
      conv.type === "group"
        ? conv.name || "Group"
        : getDisplayName(conv.other_user);
    const preview = conv.last_message?.body || "";
    return (
      title.toLowerCase().includes(query) ||
      preview.toLowerCase().includes(query)
    );
  });

  return (
    <section
      aria-label="Conversations"
      className="flex h-full w-80 shrink-0 flex-col border-r"
      style={{
        backgroundColor: "var(--bg-sidebar)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <h1
            className="text-xl font-bold tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            {APP_NAME}
          </h1>
          <span
            title="End-to-end encrypted UI (mocked)"
            className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium"
            style={{
              backgroundColor: "var(--bg-divider-pill)",
              color: "var(--text-secondary)",
            }}
          >
            <Lock className="mr-0.5 h-2.5 w-2.5" />
            E2EE
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={unreadOnly ? "Showing unread only" : "Filter unread chats"}
            onClick={toggleUnreadOnly}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition"
            style={{
              backgroundColor: unreadOnly ? "var(--bg-selected)" : "transparent",
              color: unreadOnly ? "var(--accent-blue)" : "var(--text-secondary)",
            }}
          >
            <Filter className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Contacts"
            onClick={() => openModal("add-contact")}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <UserPlus className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="New group"
            onClick={() => openModal("new-group")}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <Users className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="New chat"
            onClick={() => openModal("new-chat")}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{ color: "var(--text-primary)" }}
          >
            <PenSquare className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="px-3 pb-3">
        <div
          className="flex items-center gap-2 rounded-full px-3 py-2"
          style={{ backgroundColor: "var(--bg-input)" }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Chat list */}
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {isLoadingConversations && conversationOrder.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
            Loading chats...
          </p>
        ) : visibleIds.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
            {query || unreadOnly ? "No matching conversations." : "No chats yet."}
          </p>
        ) : (
          <div className="space-y-0.5">
            {visibleIds.map((cid) => {
              const conv = conversations[cid];
              const typingIds = (typingByConversation[cid] ?? []).filter(
                (uid) => uid !== user.id
              );
              const presence =
                conv.type === "direct" && conv.other_user
                  ? presenceByUser[conv.other_user.id]
                  : undefined;

              return (
                <ChatListItem
                  key={cid}
                  conversation={conv}
                  currentUserId={user.id}
                  isSelected={cid === activeConversationId}
                  isTyping={typingIds.length > 0}
                  presence={presence}
                  onSelect={(id) => setActiveConversation(id)}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
