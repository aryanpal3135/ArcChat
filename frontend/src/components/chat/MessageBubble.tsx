"use client";

import { MessageTicks } from "@/components/chat/MessageTicks";
import { Avatar } from "@/components/common/Avatar";
import { formatTime, getDisplayName } from "@/lib/format";
import type { Message } from "@/types";

const SENDER_NAME_COLORS: Record<string, string> = {
  blue: "#2c6bed",
  teal: "#0d9488",
  green: "#059669",
  indigo: "#4f46e5",
  purple: "#7c3aed",
  orange: "#ea580c",
  pink: "#db2777",
};

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  isGroup: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
}

export function MessageBubble({
  message,
  isOwn,
  isGroup,
  isFirstInGroup,
  isLastInGroup,
}: MessageBubbleProps) {
  if (message.type === "system") {
    return (
      <div className="my-2 flex justify-center">
        <span
          className="rounded-full px-3 py-1 text-xs"
          style={{
            backgroundColor: "var(--bg-divider-pill)",
            color: "var(--text-secondary)",
          }}
        >
          {message.body}
        </span>
      </div>
    );
  }

  // Signal-style corner rounding: tighten inner corners for consecutive grouped bubbles
  const bubbleRadius = isOwn
    ? [
        "rounded-2xl",
        !isFirstInGroup ? "rounded-tr-md" : "",
        !isLastInGroup ? "rounded-br-md" : "",
      ].join(" ")
    : [
        "rounded-2xl",
        !isFirstInGroup ? "rounded-tl-md" : "",
        !isLastInGroup ? "rounded-bl-md" : "",
      ].join(" ");

  const senderName = getDisplayName(message.sender);
  const senderColor =
    SENDER_NAME_COLORS[message.sender?.avatar_color ?? "blue"] ?? "#2c6bed";

  return (
    <div
      className={`flex items-end gap-2 ${isOwn ? "justify-end" : "justify-start"} ${
        isFirstInGroup ? "mt-2.5" : "mt-0.5"
      }`}
    >
      {/* In group chats, show sender avatar beside the last bubble in a consecutive run */}
      {!isOwn && isGroup && (
        <div className="w-7 shrink-0">
          {isLastInGroup && (
            <Avatar
              name={senderName}
              color={message.sender?.avatar_color}
              imageUrl={message.sender?.avatar_url}
              size="sm"
            />
          )}
        </div>
      )}

      <div
        className={`max-w-[72%] px-3.5 py-2 shadow-2xs ${bubbleRadius}`}
        style={{
          backgroundColor: isOwn
            ? "var(--bg-bubble-sent)"
            : "var(--bg-bubble-received)",
          color: isOwn ? "var(--text-on-sent)" : "var(--text-primary)",
        }}
      >
        {!isOwn && isGroup && isFirstInGroup && (
          <p className="mb-0.5 text-xs font-semibold" style={{ color: senderColor }}>
            {senderName}
          </p>
        )}

        {message.reply_to && (
          <div
            className="mb-1.5 rounded-lg border-l-3 px-2.5 py-1 text-xs"
            style={{
              backgroundColor: isOwn
                ? "rgba(255, 255, 255, 0.16)"
                : "rgba(0, 0, 0, 0.06)",
              borderColor: isOwn ? "#ffffff" : "var(--accent-blue)",
            }}
          >
            <p className="font-semibold">{message.reply_to.sender_name}</p>
            <p className="truncate opacity-85">{message.reply_to.body}</p>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-x-2.5 gap-y-0.5">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
            {message.body}
          </p>

          <span className="ml-auto inline-flex shrink-0 items-center gap-1 pt-1 text-[10px] leading-none">
            <span
              style={{
                color: isOwn ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
              }}
            >
              {formatTime(message.created_at)}
            </span>
            {isOwn && <MessageTicks status={message.status} onSentBubble />}
          </span>
        </div>
      </div>
    </div>
  );
}
