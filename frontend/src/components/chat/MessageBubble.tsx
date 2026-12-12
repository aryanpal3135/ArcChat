"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Forward, Info, MoreHorizontal, Reply } from "lucide-react";

import { MessageTicks } from "@/components/chat/MessageTicks";
import { Avatar } from "@/components/common/Avatar";
import { formatTime, getDisplayName } from "@/lib/format";
import { useUiStore } from "@/store/uiStore";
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
  onReply: (message: Message) => void;
}

export function MessageBubble({
  message,
  isOwn,
  isGroup,
  isFirstInGroup,
  isLastInGroup,
  onReply,
}: MessageBubbleProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const addToast = useUiStore((s) => s.addToast);
  const openMessageInfo = useUiStore((s) => s.openMessageInfo);
  const openForwardMessage = useUiStore((s) => s.openForwardMessage);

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
      await navigator.clipboard.writeText(message.body);
      addToast("Copied text", "info");
    } catch {
      addToast("Could not copy text", "error");
    }
  }

  const actionMenu = (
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
          className={`absolute bottom-8 z-30 w-36 rounded-xl border p-1 shadow-lg ${
            isOwn ? "right-0" : "left-0"
          }`}
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {!message.isOptimistic && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onReply(message);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition hover:opacity-80"
              style={{ backgroundColor: "transparent" }}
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
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition hover:opacity-80"
            style={{ backgroundColor: "transparent" }}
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
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openForwardMessage(message);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition hover:opacity-80"
            style={{ backgroundColor: "transparent" }}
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
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition hover:opacity-80"
            style={{ backgroundColor: "transparent" }}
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
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`group flex items-end gap-1.5 ${isOwn ? "justify-end" : "justify-start"} ${
        isFirstInGroup ? "mt-2.5" : "mt-0.5"
      }`}
    >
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

      {!isOwn && actionMenu}
    </div>
  );
}
