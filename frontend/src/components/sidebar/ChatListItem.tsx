"use client";

import { MessageTicks } from "@/components/chat/MessageTicks";
import { Avatar } from "@/components/common/Avatar";
import { formatChatListTime, getDisplayName } from "@/lib/format";
import type { Conversation, PresenceState } from "@/types";

interface ChatListItemProps {
  conversation: Conversation;
  currentUserId: number;
  isSelected: boolean;
  isTyping: boolean;
  presence?: PresenceState;
  onSelect: (conversationId: number) => void;
}

export function ChatListItem({
  conversation,
  currentUserId,
  isSelected,
  isTyping,
  presence,
  onSelect,
}: ChatListItemProps) {
  const isGroup = conversation.type === "group";
  const title = isGroup
    ? conversation.name || "Untitled Group"
    : getDisplayName(conversation.other_user);

  const isOnline = !isGroup
    ? presence?.is_online ?? conversation.other_user?.is_online ?? false
    : false;

  const avatarColor = isGroup
    ? "indigo"
    : conversation.other_user?.avatar_color || "blue";
  const avatarUrl = isGroup
    ? conversation.avatar_url
    : conversation.other_user?.avatar_url;

  const lastMsg = conversation.last_message;
  const isSentByMe = lastMsg?.sender_id === currentUserId;
  const timestamp = lastMsg?.created_at || conversation.last_activity_at;

  function renderPreviewText(): string {
    if (isTyping) return "Typing...";
    if (!lastMsg) return "No messages yet";
    if (lastMsg.type === "system") return lastMsg.body;

    const contentPreview =
      lastMsg.body ||
      (lastMsg.attachment_type?.startsWith("image/")
        ? "📷 Photo"
        : lastMsg.attachment_name
          ? `📎 ${lastMsg.attachment_name}`
          : "");

    if (isGroup && lastMsg.sender) {
      const senderPrefix = isSentByMe ? "You" : getDisplayName(lastMsg.sender).split(" ")[0];
      return `${senderPrefix}: ${contentPreview}`;
    }
    return contentPreview;
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(conversation.id)}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition"
      style={{
        backgroundColor: isSelected ? "var(--bg-selected)" : "transparent",
      }}
      onMouseEnter={(e) => {
        if (!isSelected) e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
      }}
      onMouseLeave={(e) => {
        if (!isSelected) e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      <Avatar
        name={title}
        color={avatarColor}
        imageUrl={avatarUrl}
        size="lg"
        isOnline={isOnline}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className="truncate text-sm font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {title}
          </span>
          <span
            className="shrink-0 text-[11px]"
            style={{
              color:
                conversation.unread_count > 0
                  ? "var(--accent-blue)"
                  : "var(--text-secondary)",
            }}
          >
            {formatChatListTime(timestamp)}
          </span>
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            {!isTyping && isSentByMe && lastMsg && lastMsg.type === "text" && (
              <MessageTicks status={lastMsg.status} onSentBubble={false} />
            )}
            <p
              className={`truncate text-xs ${
                isTyping ? "font-medium" : ""
              } ${lastMsg?.type === "system" ? "italic" : ""}`}
              style={{
                color: isTyping ? "var(--accent-blue)" : "var(--text-secondary)",
              }}
            >
              {renderPreviewText()}
            </p>
          </div>

          {conversation.unread_count > 0 && (
            <span
              className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              {conversation.unread_count}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
