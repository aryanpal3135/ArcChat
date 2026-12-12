"use client";

import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Copy,
  Edit3,
  FileText,
  Forward,
  Info,
  MoreHorizontal,
  Pin,
  PinOff,
  Reply,
  Timer,
  Trash2,
} from "lucide-react";

import { MessageTicks } from "@/components/chat/MessageTicks";
import { Avatar } from "@/components/common/Avatar";
import { API_BASE_URL } from "@/lib/api";
import { formatTime, getDisplayName } from "@/lib/format";
import { useUiStore } from "@/store/uiStore";
import type { Message } from "@/types";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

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
  currentUserId: number;
  isOwn: boolean;
  isGroup: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isPinned: boolean;
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
  onPin: (messageId: number | null) => void;
  onReact: (messageId: number, emoji: string) => void;
}

export function MessageBubble({
  message,
  currentUserId,
  isOwn,
  isGroup,
  isFirstInGroup,
  isLastInGroup,
  isPinned,
  onReply,
  onEdit,
  onPin,
  onReact,
}: MessageBubbleProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const addToast = useUiStore((s) => s.addToast);
  const openMessageInfo = useUiStore((s) => s.openMessageInfo);
  const openForwardMessage = useUiStore((s) => s.openForwardMessage);
  const openDeleteMessage = useUiStore((s) => s.openDeleteMessage);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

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

  async function handleCopy() {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(message.body || message.attachment_name || "");
      addToast("Copied text", "info");
    } catch {
      addToast("Could not copy text", "error");
    }
  }

  // Group reactions by emoji: [{ emoji, count, mine }]
  const groupedReactions = (() => {
    const map = new Map<string, { emoji: string; count: number; mine: boolean }>();
    for (const r of message.reactions ?? []) {
      const existing = map.get(r.emoji);
      if (existing) {
        existing.count += 1;
        if (r.user_id === currentUserId) existing.mine = true;
      } else {
        map.set(r.emoji, {
          emoji: r.emoji,
          count: 1,
          mine: r.user_id === currentUserId,
        });
      }
    }
    return Array.from(map.values());
  })();

  const attachmentSrc =
    !message.is_deleted && message.attachment_url
      ? message.attachment_url.startsWith("http")
        ? message.attachment_url
        : `${API_BASE_URL}${message.attachment_url}`
      : null;
  const isImageAttachment =
    Boolean(attachmentSrc) && Boolean(message.attachment_type?.startsWith("image/"));

  const menuItemClass =
    "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition hover:opacity-80";

  const actionMenu = !message.is_deleted && (
    <div ref={menuRef} className="relative flex shrink-0 items-center self-center">
      <button
        type="button"
        aria-label="Message actions"
        onClick={() => setMenuOpen((v) => !v)}
        className={`flex h-7 w-7 items-center justify-center rounded-full transition hover:opacity-100 ${
          menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-80"
        }`}
        style={{
          color: "var(--text-secondary)",
          backgroundColor: menuOpen ? "var(--bg-surface-hover)" : "transparent",
        }}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {menuOpen && (
        <div
          className={`absolute bottom-8 z-30 w-48 rounded-xl border p-1.5 shadow-lg ${
            isOwn ? "right-0" : "left-0"
          }`}
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {!message.isOptimistic && (
            <div
              className="mb-1 flex items-center justify-between border-b px-1 pb-1.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onReact(message.id, emoji);
                  }}
                  className="rounded-md p-1 text-sm transition hover:scale-115"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {!message.isOptimistic && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onReply(message);
              }}
              className={menuItemClass}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <Reply className="h-3.5 w-3.5" />
              Reply
            </button>
          )}

          {isOwn && !message.isOptimistic && message.body && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onEdit(message);
              }}
              className={menuItemClass}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopy()}
            className={menuItemClass}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy text
          </button>

          {!message.isOptimistic && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onPin(isPinned ? null : message.id);
              }}
              className={menuItemClass}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              {isPinned ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  Unpin
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  Pin
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openForwardMessage(message);
            }}
            className={menuItemClass}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <Forward className="h-3.5 w-3.5" />
            Forward
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openMessageInfo(message);
            }}
            className={menuItemClass}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <Info className="h-3.5 w-3.5" />
            Info
          </button>

          {!message.isOptimistic && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openDeleteMessage(message);
              }}
              className={`${menuItemClass} text-red-500`}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      id={message.id > 0 ? `msg-${message.id}` : undefined}
      className={`group flex flex-col ${isOwn ? "items-end" : "items-start"} ${
        isFirstInGroup ? "mt-2.5" : "mt-0.5"
      }`}
    >
      <div className={`flex w-full items-end gap-1.5 ${isOwn ? "justify-end" : "justify-start"}`}>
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

        {isOwn && actionMenu}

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

          {!message.is_deleted && message.reply_to && (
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

          {attachmentSrc && (
            <div className={message.body ? "mb-2" : "mb-0.5"}>
              {isImageAttachment ? (
                <a href={attachmentSrc} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={attachmentSrc}
                    alt={message.attachment_name || "Image attachment"}
                    className="max-h-64 rounded-xl object-cover"
                  />
                </a>
              ) : (
                <a
                  href={attachmentSrc}
                  target="_blank"
                  rel="noreferrer"
                  download={message.attachment_name || undefined}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium underline-offset-2 hover:underline"
                  style={{
                    backgroundColor: isOwn
                      ? "rgba(255, 255, 255, 0.16)"
                      : "rgba(0, 0, 0, 0.06)",
                  }}
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="truncate">{message.attachment_name || "Download file"}</span>
                </a>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-x-2.5 gap-y-0.5">
            {message.is_deleted ? (
              <p className="inline-flex items-center gap-1.5 text-sm italic opacity-80">
                <Ban className="h-3.5 w-3.5 shrink-0" />
                <span>This message was deleted</span>
              </p>
            ) : (
              message.body && (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                  {message.body}
                </p>
              )
            )}

            <span className="ml-auto inline-flex shrink-0 items-center gap-1 pt-1 text-[10px] leading-none">
              {!message.is_deleted && message.edited_at && (
                <span
                  style={{
                    color: isOwn ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
                  }}
                >
                  Edited
                </span>
              )}
              {!message.is_deleted && message.expires_at && (
                <Timer
                  aria-label="Disappearing message"
                  className="h-3 w-3"
                  style={{
                    color: isOwn ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
                  }}
                />
              )}
              <span
                style={{
                  color: isOwn ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
                }}
              >
                {formatTime(message.created_at)}
              </span>
              {isOwn && !message.is_deleted && (
                <MessageTicks status={message.status} onSentBubble />
              )}
            </span>
          </div>
        </div>

        {!isOwn && actionMenu}
      </div>

      {!message.is_deleted && groupedReactions.length > 0 && (
        <div
          className={`mt-1 flex flex-wrap gap-1 ${
            !isOwn && isGroup ? "pl-9" : ""
          }`}
        >
          {groupedReactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              onClick={() => onReact(message.id, r.emoji)}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition hover:opacity-85"
              style={{
                backgroundColor: r.mine ? "var(--bg-selected)" : "var(--bg-surface)",
                borderColor: r.mine ? "var(--accent-blue)" : "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <span>{r.emoji}</span>
              {r.count > 1 && <span className="text-[10px] font-semibold">{r.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
