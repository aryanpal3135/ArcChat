"use client";

import { Info, Lock, Phone, Video } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { formatLastSeen, getDisplayName } from "@/lib/format";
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
  const addToast = useUiStore((s) => s.addToast);
  const openModal = useUiStore((s) => s.openModal);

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
      <div className="flex min-w-0 items-center gap-3">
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
            <Lock
              aria-label="End-to-end encrypted"
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-secondary)" }}
            />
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
          title="Voice call (coming soon)"
          onClick={() => addToast("Calls coming soon")}
          className="flex h-9 w-9 items-center justify-center rounded-full transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
        >
          <Phone className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          title="Video call (coming soon)"
          onClick={() => addToast("Video calls coming soon")}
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
