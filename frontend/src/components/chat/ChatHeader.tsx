"use client";

import { ArrowLeft, Info, Lock, Phone, Timer, Video } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { formatLastSeen, getDisplayName } from "@/lib/format";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { Conversation, PresenceState } from "@/types";

interface ChatHeaderProps {
  conversation: Conversation;
  presence?: PresenceState;
  typingUserIds: number[];
}

export function ChatHeader({
  conversation,
  presence,
  typingUserIds,
}: ChatHeaderProps) {
  const openModal = useUiStore((s) => s.openModal);
  const setActiveConversation = useChatStore((s) => s.setActiveConversation);

  const isGroup = conversation.type === "group";
  const title = isGroup
    ? conversation.name || "Untitled Group"
    : getDisplayName(conversation.other_user);

  const isOnline = !isGroup
    ? presence?.is_online ?? conversation.other_user?.is_online ?? false
    : false;
  const lastSeenAt = !isGroup
    ? presence?.last_seen_at ?? conversation.other_user?.last_seen_at ?? null
    : null;

  const avatarColor = isGroup
    ? "indigo"
    : conversation.other_user?.avatar_color || "blue";
  const avatarUrl = isGroup
    ? conversation.avatar_url
    : conversation.other_user?.avatar_url;

  function getSubtitle(): { text: string; accent: boolean } {
    if (typingUserIds.length > 0) {
      if (!isGroup) return { text: "Typing...", accent: true };
      const names = typingUserIds
        .map((uid) => {
          const member = conversation.members.find((m) => m.user_id === uid);
          return member ? getDisplayName(member.user).split(" ")[0] : "Someone";
        })
        .join(", ");
      return { text: `${names} typing...`, accent: true };
    }

    if (isGroup) {
      return { text: `${conversation.members.length} members`, accent: false };
    }
    return { text: formatLastSeen(isOnline, lastSeenAt), accent: isOnline };
  }

  const subtitle = getSubtitle();

  return (
    <header
      className="flex h-16 shrink-0 items-center justify-between border-b px-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setActiveConversation(null)}
          aria-label="Back to chats"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full md:hidden"
          style={{ color: "var(--text-primary)" }}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <Avatar
          name={title}
          color={avatarColor}
          imageUrl={avatarUrl}
          size="md"
          isOnline={isOnline}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2
              className="truncate text-base font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {title}
            </h2>
            <button
              type="button"
              onClick={() => openModal("encryption-info")}
              title="View encryption details"
              className="shrink-0 hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
            >
              <Lock aria-label="End-to-end encrypted" className="h-3.5 w-3.5" />
            </button>
          </div>
          <p
            className="truncate text-xs font-medium"
            style={{
              color: subtitle.accent ? "var(--accent-blue)" : "var(--text-secondary)",
            }}
          >
            {subtitle.text}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Disappearing messages"
          onClick={() => openModal("disappearing-messages")}
          className="inline-flex h-9 items-center gap-1 rounded-full px-2 transition hover:opacity-80"
          style={{
            color: conversation.disappearing_seconds
              ? "var(--accent-blue)"
              : "var(--text-secondary)",
            backgroundColor: conversation.disappearing_seconds
              ? "var(--bg-selected)"
              : "transparent",
          }}
        >
          <Timer className="h-4.5 w-4.5" />
          {conversation.disappearing_seconds && (
            <span className="text-[11px] font-semibold">
              {conversation.disappearing_seconds < 60
                ? `${conversation.disappearing_seconds}s`
                : conversation.disappearing_seconds < 3600
                  ? `${conversation.disappearing_seconds / 60}m`
                  : `${conversation.disappearing_seconds / 3600}h`}
            </span>
          )}
        </button>

        <button
          type="button"
          title="Voice call"
          onClick={() =>
            openModal(
              "coming-soon",
              "Voice Call",
              "Encrypted voice calling is simulated as Coming Soon."
            )
          }
          className="flex h-9 w-9 items-center justify-center rounded-full transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          <Phone className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          title="Video call"
          onClick={() =>
            openModal(
              "coming-soon",
              "Video Call",
              "Encrypted video calling is simulated as Coming Soon."
            )
          }
          className="flex h-9 w-9 items-center justify-center rounded-full transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          <Video className="h-4.5 w-4.5" />
        </button>

        {isGroup && (
          <button
            type="button"
            title="Group info & members"
            onClick={() => openModal("group-info")}
            className="flex h-9 w-9 items-center justify-center rounded-full transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <Info className="h-4.5 w-4.5" />
          </button>
        )}
      </div>
    </header>
  );
}
