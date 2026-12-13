"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock, MessageSquareLock, Pin, X } from "lucide-react";

import { ChatHeader } from "@/components/chat/ChatHeader";
import { Composer } from "@/components/chat/Composer";
import { MessageList } from "@/components/chat/MessageList";
import { ApiError } from "@/lib/api";
import { APP_NAME, getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { Message } from "@/types";

const EMPTY_MESSAGES: never[] = [];
const EMPTY_TYPING: number[] = [];

export function ChatPane() {
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const user = useAuthStore((s) => s.user);
  const addToast = useUiStore((s) => s.addToast);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const messagesByConversation = useChatStore((s) => s.messagesByConversation);
  const hasMoreByConversation = useChatStore((s) => s.hasMoreByConversation);
  const loadedHistoryByConversation = useChatStore(
    (s) => s.loadedHistoryByConversation
  );
  const isLoadingMessages = useChatStore((s) => s.isLoadingMessages);
  const messageErrorByConversation = useChatStore(
    (s) => s.messageErrorByConversation
  );
  const typingByConversation = useChatStore((s) => s.typingByConversation);
  const presenceByUser = useChatStore((s) => s.presenceByUser);
  const lastReadSentByConversation = useChatStore(
    (s) => s.lastReadSentByConversation
  );
  const loadMessages = useChatStore((s) => s.loadMessages);
  const loadOlderMessages = useChatStore((s) => s.loadOlderMessages);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const editMessage = useChatStore((s) => s.editMessage);
  const pinMessage = useChatStore((s) => s.pinMessage);
  const toggleReaction = useChatStore((s) => s.toggleReaction);
  const pruneExpiredMessages = useChatStore((s) => s.pruneExpiredMessages);
  const markConversationRead = useChatStore((s) => s.markConversationRead);
  const sendTyping = useChatStore((s) => s.sendTyping);

  const activeConversation =
    activeConversationId !== null ? conversations[activeConversationId] : undefined;

  const messages =
    activeConversationId !== null
      ? messagesByConversation[activeConversationId] ?? EMPTY_MESSAGES
      : EMPTY_MESSAGES;

  const hasLoadedOnce =
    activeConversationId !== null &&
    loadedHistoryByConversation[activeConversationId] === true;

  // Clear reply/edit target and fetch initial history when switching chats
  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
  }, [activeConversationId]);

  useEffect(() => {
    if (activeConversationId !== null && !hasLoadedOnce) {
      void loadMessages(activeConversationId);
    }
  }, [activeConversationId, hasLoadedOnce, loadMessages]);

  const latestPersistedOtherId = (() => {
    if (!user) return undefined;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (!m.isOptimistic && m.id > 0 && m.sender_id !== user.id) {
        return m.id;
      }
    }
    return undefined;
  })();

  const unreadCount = activeConversation?.unread_count ?? 0;
  const serverReadId =
    activeConversation?.members.find((m) => m.user_id === user?.id)
      ?.last_read_message_id ?? 0;
  const localSentReadId =
    activeConversationId !== null
      ? lastReadSentByConversation[activeConversationId] ?? 0
      : 0;
  const effectiveReadId = Math.max(serverReadId, localSentReadId);

  const hasUnreadForOpenChat =
    unreadCount > 0 ||
    (latestPersistedOtherId !== undefined &&
      latestPersistedOtherId > effectiveReadId);

  const flushReadReceipt = useCallback(() => {
    if (activeConversationId === null || !user || !hasUnreadForOpenChat) return;
    if (typeof document === "undefined") return;
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;

    void markConversationRead(activeConversationId, latestPersistedOtherId);
  }, [
    activeConversationId,
    user,
    hasUnreadForOpenChat,
    latestPersistedOtherId,
    markConversationRead,
  ]);

  // Mark messages read when active chat is open, focused, and has unread messages
  useEffect(() => {
    if (activeConversationId === null || !hasUnreadForOpenChat) return;
    flushReadReceipt();
  }, [activeConversationId, hasUnreadForOpenChat, flushReadReceipt]);

  useEffect(() => {
    if (activeConversationId === null) return;
    window.addEventListener("focus", flushReadReceipt);
    document.addEventListener("visibilitychange", flushReadReceipt);
    return () => {
      window.removeEventListener("focus", flushReadReceipt);
      document.removeEventListener("visibilitychange", flushReadReceipt);
    };
  }, [activeConversationId, flushReadReceipt]);

  // Periodically prune disappeared messages while any ephemeral message is visible
  const hasExpiringMessages = messages.some((m) => Boolean(m.expires_at));
  useEffect(() => {
    if (!hasExpiringMessages) return;
    const interval = setInterval(() => {
      pruneExpiredMessages();
    }, 1000);
    return () => clearInterval(interval);
  }, [hasExpiringMessages, pruneExpiredMessages]);

  if (!user || !activeConversation) {
    return (
      <section
        aria-label="Empty chat view"
        className="hidden flex-1 flex-col items-center justify-center p-8 text-center md:flex"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        <div
          className="mb-4 flex h-16 w-16 items-center justify-center rounded-full"
          style={{
            backgroundColor: "var(--bg-divider-pill)",
            color: "var(--accent-blue)",
          }}
        >
          <MessageSquareLock className="h-8 w-8" />
        </div>
        <h2
          className="text-lg font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          Welcome to {APP_NAME}
        </h2>
        <p
          className="mt-1.5 max-w-sm text-sm"
          style={{ color: "var(--text-secondary)" }}
        >
          Select a conversation from the sidebar to start messaging in real time.
        </p>
        <div
          className="mt-6 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
          style={{
            backgroundColor: "var(--bg-divider-pill)",
            color: "var(--text-secondary)",
          }}
        >
          <Lock className="h-3.5 w-3.5" />
          End-to-end encrypted UI (mocked)
        </div>
      </section>
    );
  }

  const typingUserIds = (typingByConversation[activeConversation.id] ?? EMPTY_TYPING).filter(
    (uid) => uid !== user.id
  );
  const peerPresence =
    activeConversation.type === "direct" && activeConversation.other_user
      ? presenceByUser[activeConversation.other_user.id]
      : undefined;

  async function handlePinMessage(messageId: number | null) {
    if (!activeConversation) return;
    try {
      await pinMessage(activeConversation.id, messageId);
      addToast(messageId ? "Message pinned" : "Message unpinned", "info");
    } catch (err) {
      addToast(
        err instanceof ApiError ? err.message : "Could not update pinned message",
        "error"
      );
    }
  }

  return (
    <section
      aria-label="Active chat"
      className="flex h-full min-w-0 flex-1 flex-col"
      style={{ backgroundColor: "var(--bg-app)" }}
    >
      <ChatHeader
        conversation={activeConversation}
        presence={peerPresence}
        typingUserIds={typingUserIds}
      />

      {activeConversation.pinned_message && (
        <div
          className="flex items-center justify-between border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() => {
              const targetEl = document.getElementById(
                `msg-${activeConversation.pinned_message?.id}`
              );
              targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-80"
          >
            <Pin className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-blue)" }} />
            <div className="min-w-0">
              <span className="font-semibold" style={{ color: "var(--accent-blue)" }}>
                Pinned · {getDisplayName(activeConversation.pinned_message.sender)}:{" "}
              </span>
              <span className="truncate" style={{ color: "var(--text-secondary)" }}>
                {activeConversation.pinned_message.body ||
                  activeConversation.pinned_message.attachment_name ||
                  "Attachment"}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void handlePinMessage(null)}
            title="Unpin message"
            className="ml-2 shrink-0 rounded-full p-1 hover:opacity-75"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <MessageList
        conversation={activeConversation}
        messages={messages}
        hasMore={hasMoreByConversation[activeConversation.id] ?? false}
        hasLoadedHistory={hasLoadedOnce}
        isLoading={isLoadingMessages[activeConversation.id] ?? false}
        loadError={messageErrorByConversation[activeConversation.id] ?? null}
        currentUserId={user.id}
        typingUserIds={typingUserIds}
        onLoadOlder={() => void loadOlderMessages(activeConversation.id)}
        onRetryLoad={() => void loadMessages(activeConversation.id)}
        onReply={(msg) => {
          setEditingMessage(null);
          setReplyingTo(msg);
        }}
        onEdit={(msg) => {
          setReplyingTo(null);
          setEditingMessage(msg);
        }}
        onPin={(msgId) => void handlePinMessage(msgId)}
        onReact={(msgId, emoji) => toggleReaction(msgId, emoji)}
      />

      <Composer
        conversationId={activeConversation.id}
        replyTo={replyingTo}
        editingMessage={editingMessage}
        onCancelReply={() => setReplyingTo(null)}
        onCancelEdit={() => setEditingMessage(null)}
        onSaveEdit={(msgId, body) => {
          editMessage(msgId, body);
          setEditingMessage(null);
        }}
        onSend={(body, attachment) => {
          sendMessage(activeConversation.id, body, user, replyingTo, attachment);
          setReplyingTo(null);
        }}
        onTypingChange={(isTyping) => sendTyping(activeConversation.id, isTyping)}
      />
    </section>
  );
}
