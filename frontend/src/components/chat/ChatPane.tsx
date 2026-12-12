"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock, MessageSquareLock } from "lucide-react";

import { ChatHeader } from "@/components/chat/ChatHeader";
import { Composer } from "@/components/chat/Composer";
import { MessageList } from "@/components/chat/MessageList";
import { APP_NAME } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import type { Message } from "@/types";

const EMPTY_MESSAGES: never[] = [];
const EMPTY_TYPING: number[] = [];

export function ChatPane() {
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const user = useAuthStore((s) => s.user);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const messagesByConversation = useChatStore((s) => s.messagesByConversation);
  const hasMoreByConversation = useChatStore((s) => s.hasMoreByConversation);
  const loadedHistoryByConversation = useChatStore(
    (s) => s.loadedHistoryByConversation
  );
  const isLoadingMessages = useChatStore((s) => s.isLoadingMessages);
  const typingByConversation = useChatStore((s) => s.typingByConversation);
  const presenceByUser = useChatStore((s) => s.presenceByUser);
  const lastReadSentByConversation = useChatStore(
    (s) => s.lastReadSentByConversation
  );
  const loadMessages = useChatStore((s) => s.loadMessages);
  const loadOlderMessages = useChatStore((s) => s.loadOlderMessages);
  const sendMessage = useChatStore((s) => s.sendMessage);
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

  // Clear reply target and fetch initial history when switching chats
  useEffect(() => {
    setReplyingTo(null);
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

      <MessageList
        conversation={activeConversation}
        messages={messages}
        hasMore={hasMoreByConversation[activeConversation.id] ?? false}
        hasLoadedHistory={hasLoadedOnce}
        isLoading={isLoadingMessages[activeConversation.id] ?? false}
        currentUserId={user.id}
        typingUserIds={typingUserIds}
        onLoadOlder={() => void loadOlderMessages(activeConversation.id)}
        onReply={(msg) => setReplyingTo(msg)}
        onReact={(msgId, emoji) => toggleReaction(msgId, emoji)}
      />

      <Composer
        conversationId={activeConversation.id}
        replyTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        onSend={(body, attachment) => {
          sendMessage(activeConversation.id, body, user, replyingTo, attachment);
          setReplyingTo(null);
        }}
        onTypingChange={(isTyping) => sendTyping(activeConversation.id, isTyping)}
      />
    </section>
  );
}
