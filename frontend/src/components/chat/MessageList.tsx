"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, Lock } from "lucide-react";

import { MessageBubble } from "@/components/chat/MessageBubble";
import { Avatar } from "@/components/common/Avatar";
import { formatDateDivider, getDisplayName } from "@/lib/format";
import type { Conversation, Message } from "@/types";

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
  conversation: Conversation;
  messages: Message[];
  hasMore: boolean;
  hasLoadedHistory: boolean;
  isLoading: boolean;
  loadError: string | null;
  currentUserId: number;
  typingUserIds: number[];
  onLoadOlder: () => void;
  onRetryLoad: () => void;
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
  onPin: (messageId: number | null) => void;
  onReact: (messageId: number, emoji: string) => void;
}

export function MessageList({
  conversation,
  messages,
  hasMore,
  hasLoadedHistory,
  isLoading,
  loadError,
  currentUserId,
  typingUserIds,
  onLoadOlder,
  onRetryLoad,
  onReply,
  onEdit,
  onPin,
  onReact,
}: MessageListProps) {
  const conversationId = conversation.id;
  const isGroup = conversation.type === "group";
  const members = conversation.members;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  // Track previous scroll state to keep viewport steady when older messages prepend
  const prevScrollRef = useRef<{ height: number; top: number } | null>(null);
  const prevConversationRef = useRef<number | null>(null);
  const prevMessageCountRef = useRef(0);
  const prevFirstIdRef = useRef<number | null>(null);
  const prevLoadedHistoryRef = useRef(false);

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
      prevLoadedHistoryRef.current = false;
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
    const justFinishedInitialHistory = !prevLoadedHistoryRef.current && hasLoadedHistory;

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
    } else if ((prevCount === 0 || justFinishedInitialHistory) && messages.length > 0) {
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
    prevLoadedHistoryRef.current = hasLoadedHistory;
  }, [messages, currentUserId, hasLoadedHistory]);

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

        {!hasMore && hasLoadedHistory && (
          <div className="mx-auto mb-5 flex max-w-sm flex-col items-center text-center">
            {!isGroup && conversation.other_user && (
              <div
                className="mb-3 flex w-full flex-col items-center rounded-2xl border px-5 py-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <Avatar
                  name={getDisplayName(conversation.other_user)}
                  color={conversation.other_user.avatar_color}
                  imageUrl={conversation.other_user.avatar_url}
                  size="xl"
                />
                <h3 className="mt-2.5 text-base font-semibold">
                  {getDisplayName(conversation.other_user)}
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  {conversation.other_user.username
                    ? `@${conversation.other_user.username}`
                    : conversation.other_user.phone_number}
                </p>
              </div>
            )}
            <div
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
              style={{
                backgroundColor: "var(--bg-divider-pill)",
                color: "var(--text-secondary)",
              }}
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Messages in this chat are end-to-end encrypted</span>
            </div>
          </div>
        )}

        {loadError ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-red-500">{loadError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-3 rounded-xl px-4 py-1.5 text-xs font-medium text-white"
              style={{ backgroundColor: "var(--accent-blue)" }}
            >
              Retry
            </button>
          </div>
        ) : isLoading && messages.length === 0 ? (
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
                  currentUserId={currentUserId}
                  isOwn={msg.sender_id === currentUserId}
                  isGroup={isGroup}
                  isFirstInGroup={isFirstInGroup}
                  isLastInGroup={isLastInGroup}
                  isPinned={conversation.pinned_message_id === msg.id}
                  onReply={onReply}
                  onEdit={onEdit}
                  onPin={onPin}
                  onReact={onReact}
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
