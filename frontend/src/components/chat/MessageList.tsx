"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, Lock } from "lucide-react";

import { MessageBubble } from "@/components/chat/MessageBubble";
import { formatDateDivider, getDisplayName } from "@/lib/format";
import type { ConversationMember, Message } from "@/types";

const GROUP_WINDOW_MS = 3 * 60 * 1000;

function isSameCalendarDay(aIso: string, bIso: string): boolean {
  const a = new Date(aIso);
  const b = new Date(bIso);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function canGroupMessages(prev: Message | undefined, curr: Message): boolean {
  if (!prev || prev.type === "system" || curr.type === "system") return false;
  if (prev.sender_id !== curr.sender_id) return false;
  if (!isSameCalendarDay(prev.created_at, curr.created_at)) return false;
  const diff =
    new Date(curr.created_at).getTime() - new Date(prev.created_at).getTime();
  return diff >= 0 && diff <= GROUP_WINDOW_MS;
}

interface MessageListProps {
  conversationId: number;
  isGroup: boolean;
  messages: Message[];
  hasMore: boolean;
  isLoading: boolean;
  currentUserId: number;
  typingUserIds: number[];
  members: ConversationMember[];
  onLoadOlder: () => void;
}

export function MessageList({
  conversationId,
  isGroup,
  messages,
  hasMore,
  isLoading,
  currentUserId,
  typingUserIds,
  members,
  onLoadOlder,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  // Track previous scroll state to keep viewport steady when older messages prepend
  const prevScrollRef = useRef<{ height: number; top: number } | null>(null);
  const prevConversationRef = useRef<number | null>(null);
  const prevMessageCountRef = useRef(0);
  const prevFirstIdRef = useRef<number | null>(null);

  function scrollToBottom(behavior: ScrollBehavior = "auto") {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setShowJumpButton(false);
  }

  // Reset tracking when switching conversations
  useEffect(() => {
    if (prevConversationRef.current !== conversationId) {
      prevConversationRef.current = conversationId;
      prevMessageCountRef.current = 0;
      prevFirstIdRef.current = null;
      prevScrollRef.current = null;
      isNearBottomRef.current = true;
      setShowJumpButton(false);
    }
  }, [conversationId]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const firstId = messages[0]?.id ?? null;
    const prevFirstId = prevFirstIdRef.current;
    const prevCount = prevMessageCountRef.current;

    // 1. Older messages were prepended at the top -> preserve scroll offset
    if (
      prevScrollRef.current &&
      prevFirstId !== null &&
      firstId !== null &&
      firstId !== prevFirstId
    ) {
      const heightDiff = el.scrollHeight - prevScrollRef.current.height;
      el.scrollTop = prevScrollRef.current.top + heightDiff;
      prevScrollRef.current = null;
    } else if (prevCount === 0 && messages.length > 0) {
      // 2. Initial messages loaded for this conversation -> snap to bottom
      el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setShowJumpButton(false);
    } else if (messages.length > prevCount) {
      // 3. New message arrived at the bottom -> auto-scroll only if near bottom or sent by me
      const newest = messages[messages.length - 1];
      if (isNearBottomRef.current || newest?.sender_id === currentUserId) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        setShowJumpButton(false);
      } else {
        setShowJumpButton(true);
      }
    }

    prevMessageCountRef.current = messages.length;
    prevFirstIdRef.current = firstId;
  }, [messages, currentUserId]);

  function handleScroll() {
    const el = containerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowJumpButton(false);
    }

    // Trigger infinite scroll upward when near top
    if (el.scrollTop < 80 && hasMore && !isLoading) {
      prevScrollRef.current = { height: el.scrollHeight, top: el.scrollTop };
      onLoadOlder();
    }
  }

  const typingLabels = typingUserIds
    .map((uid) => {
      const member = members.find((m) => m.user_id === uid);
      return member ? getDisplayName(member.user).split(" ")[0] : "Someone";
    })
    .filter(Boolean);

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto px-4 py-4 sm:px-8"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        {isLoading && hasMore && (
          <p
            className="mb-3 text-center text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            Loading older messages...
          </p>
        )}

        {!hasMore && (
          <div className="mx-auto mb-5 flex max-w-sm items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-center text-xs"
            style={{
              backgroundColor: "var(--bg-divider-pill)",
              color: "var(--text-secondary)",
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Messages in this chat are end-to-end encrypted</span>
          </div>
        )}

        {isLoading && messages.length === 0 ? (
          <p
            className="py-12 text-center text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Loading messages...
          </p>
        ) : (
          messages.map((msg, index) => {
            const prev = messages[index - 1];
            const next = messages[index + 1];
            const showDateDivider =
              !prev || !isSameCalendarDay(prev.created_at, msg.created_at);

            const isFirstInGroup = !canGroupMessages(prev, msg);
            const isLastInGroup = !next || !canGroupMessages(msg, next);

            return (
              <div key={msg.client_id || msg.id}>
                {showDateDivider && (
                  <div className="my-4 flex justify-center">
                    <span
                      className="rounded-full px-3 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: "var(--bg-divider-pill)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {formatDateDivider(msg.created_at)}
                    </span>
                  </div>
                )}

                <MessageBubble
                  message={msg}
                  isOwn={msg.sender_id === currentUserId}
                  isGroup={isGroup}
                  isFirstInGroup={isFirstInGroup}
                  isLastInGroup={isLastInGroup}
                />
              </div>
            );
          })
        )}

        {typingLabels.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <div
              className="inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs"
              style={{
                backgroundColor: "var(--bg-bubble-received)",
                color: "var(--text-secondary)",
              }}
            >
              <span className="inline-flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" />
              </span>
              {isGroup && <span>{typingLabels.join(", ")} typing</span>}
            </div>
          </div>
        )}
      </div>

      {showJumpButton && (
        <button
          type="button"
          onClick={() => scrollToBottom("smooth")}
          className="absolute right-6 bottom-4 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-white shadow-md transition hover:opacity-90"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <ArrowDown className="h-3.5 w-3.5" />
          Latest
        </button>
      )}
    </div>
  );
}
