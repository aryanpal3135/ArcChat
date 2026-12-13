import { create } from "zustand";

import {
  contactsApi,
  conversationsApi,
  syncApi,
  uploadsApi,
  usersApi,
} from "@/lib/api";
import { parseUtcDate } from "@/lib/format";
import { signalSocket } from "@/lib/socket";
import type {
  AttachmentPayload,
  Contact,
  Conversation,
  Message,
  MessageStatus,
  PresenceState,
  ServerWsEvent,
  User,
} from "@/types";

const STATUS_RANK: Record<MessageStatus, number> = {
  sending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

function maxStatus(current: MessageStatus, incoming: MessageStatus): MessageStatus {
  return STATUS_RANK[incoming] > STATUS_RANK[current] ? incoming : current;
}

function sortConversationIds(map: Record<number, Conversation>): number[] {
  return Object.values(map)
    .sort((a, b) => {
      const timeDiff =
        parseUtcDate(b.last_activity_at).getTime() -
        parseUtcDate(a.last_activity_at).getTime();
      return timeDiff !== 0 ? timeDiff : b.id - a.id;
    })
    .map((c) => c.id);
}

interface ChatState {
  conversations: Record<number, Conversation>;
  conversationOrder: number[];
  messagesByConversation: Record<number, Message[]>;
  hasMoreByConversation: Record<number, boolean>;
  loadedHistoryByConversation: Record<number, boolean>;
  typingByConversation: Record<number, number[]>;
  presenceByUser: Record<number, PresenceState>;
  activeConversationId: number | null;
  contacts: Contact[];
  isLoadingConversations: boolean;
  isLoadingMessages: Record<number, boolean>;
  messageErrorByConversation: Record<number, string | null>;
  pendingDeleteIds: Record<number, boolean>;
  lastSyncedMessageId: number;
  lastReadSentByConversation: Record<number, number>;

  fetchConversations: () => Promise<void>;
  fetchContacts: () => Promise<void>;
  searchUsers: (query: string) => Promise<User[]>;
  startDirectChat: (userId: number) => Promise<Conversation>;
  createGroup: (name: string, memberIds: number[]) => Promise<Conversation>;
  addContact: (payload: {
    contact_user_id?: number;
    phone_number?: string;
    username?: string;
    nickname?: string;
  }) => Promise<Contact>;
  removeContact: (contactId: number) => Promise<void>;
  renameGroup: (conversationId: number, name: string) => Promise<Conversation>;
  addGroupMembers: (conversationId: number, userIds: number[]) => Promise<Conversation>;
  removeOrLeaveMember: (conversationId: number, userId: number) => Promise<void>;
  setMemberRole: (
    conversationId: number,
    userId: number,
    role: "admin" | "member"
  ) => Promise<Conversation>;
  upsertConversation: (conversation: Conversation) => void;
  removeConversationLocally: (conversationId: number) => void;
  setActiveConversation: (conversationId: number | null) => void;
  loadMessages: (conversationId: number) => Promise<void>;
  loadOlderMessages: (conversationId: number) => Promise<void>;
  uploadAttachment: (file: File) => Promise<AttachmentPayload>;
  sendMessage: (
    conversationId: number,
    body: string,
    currentUser: User,
    replyTo?: Message | null,
    attachment?: AttachmentPayload | null
  ) => void;
  toggleReaction: (messageId: number, emoji: string) => void;
  editMessage: (messageId: number, body: string) => void;
  deleteMessage: (messageId: number, forEveryone: boolean) => void;
  pinMessage: (conversationId: number, messageId: number | null) => Promise<Conversation>;
  setDisappearingTimer: (conversationId: number, seconds: number | null) => Promise<Conversation>;
  pruneExpiredMessages: () => void;
  markConversationRead: (conversationId: number, upToMessageId?: number) => Promise<void>;
  sendTyping: (conversationId: number, isTyping: boolean) => void;
  syncMissedMessages: () => Promise<void>;
  handleSocketEvent: (event: ServerWsEvent, currentUserId: number | null) => void;
  reset: () => void;
}

const initialState = {
  conversations: {} as Record<number, Conversation>,
  conversationOrder: [] as number[],
  messagesByConversation: {} as Record<number, Message[]>,
  hasMoreByConversation: {} as Record<number, boolean>,
  loadedHistoryByConversation: {} as Record<number, boolean>,
  typingByConversation: {} as Record<number, number[]>,
  presenceByUser: {} as Record<number, PresenceState>,
  activeConversationId: null as number | null,
  contacts: [] as Contact[],
  isLoadingConversations: false,
  isLoadingMessages: {} as Record<number, boolean>,
  messageErrorByConversation: {} as Record<number, string | null>,
  pendingDeleteIds: {} as Record<number, boolean>,
  lastSyncedMessageId: 0,
  lastReadSentByConversation: {} as Record<number, number>,
};

export const useChatStore = create<ChatState>((set, get) => ({
  ...initialState,

  fetchConversations: async () => {
    set({ isLoadingConversations: true });
    try {
      const list = await conversationsApi.list();
      const map: Record<number, Conversation> = {};
      const nextPresence: Record<number, PresenceState> = { ...get().presenceByUser };
      let maxMessageId = get().lastSyncedMessageId;

      for (const conv of list) {
        map[conv.id] = conv;
        if (conv.last_message && conv.last_message.id > maxMessageId) {
          maxMessageId = conv.last_message.id;
        }
        if (conv.other_user) {
          nextPresence[conv.other_user.id] = {
            is_online: conv.other_user.is_online,
            last_seen_at: conv.other_user.last_seen_at,
          };
        }
        for (const member of conv.members) {
          nextPresence[member.user_id] = {
            is_online: member.user.is_online,
            last_seen_at: member.user.last_seen_at,
          };
        }
      }

      set({
        conversations: map,
        conversationOrder: sortConversationIds(map),
        presenceByUser: nextPresence,
        lastSyncedMessageId: maxMessageId,
        isLoadingConversations: false,
      });
    } catch {
      set({ isLoadingConversations: false });
    }
  },

  fetchContacts: async () => {
    try {
      const contacts = await contactsApi.list();
      set({ contacts });
    } catch {
      // Keep existing contacts if request fails
    }
  },

  searchUsers: async (query) => {
    return await usersApi.search(query);
  },

  startDirectChat: async (userId) => {
    const conv = await conversationsApi.getOrCreateDirect(userId);
    get().upsertConversation(conv);
    set({ activeConversationId: conv.id });
    return conv;
  },

  createGroup: async (name, memberIds) => {
    const conv = await conversationsApi.createGroup({ name, member_ids: memberIds });
    get().upsertConversation(conv);
    set({ activeConversationId: conv.id });
    return conv;
  },

  addContact: async (payload) => {
    const created = await contactsApi.add(payload);
    set((state) => ({ contacts: [...state.contacts, created] }));
    return created;
  },

  removeContact: async (contactId) => {
    await contactsApi.remove(contactId);
    set((state) => ({
      contacts: state.contacts.filter((c) => c.id !== contactId),
    }));
  },

  renameGroup: async (conversationId, name) => {
    const updated = await conversationsApi.renameGroup(conversationId, name);
    get().upsertConversation(updated);
    return updated;
  },

  addGroupMembers: async (conversationId, userIds) => {
    const updated = await conversationsApi.addMembers(conversationId, userIds);
    get().upsertConversation(updated);
    return updated;
  },

  removeOrLeaveMember: async (conversationId, userId) => {
    await conversationsApi.removeMember(conversationId, userId);
    const remaining = await conversationsApi.getDetail(conversationId).catch(() => null);
    if (remaining) {
      get().upsertConversation(remaining);
    } else {
      get().removeConversationLocally(conversationId);
    }
  },

  setMemberRole: async (conversationId, userId, role) => {
    const updated = await conversationsApi.updateMemberRole(conversationId, userId, role);
    get().upsertConversation(updated);
    return updated;
  },

  upsertConversation: (conversation) => {
    set((state) => {
      const nextMap = { ...state.conversations, [conversation.id]: conversation };
      return {
        conversations: nextMap,
        conversationOrder: sortConversationIds(nextMap),
      };
    });
  },

  removeConversationLocally: (conversationId) => {
    set((state) => {
      const nextMap = { ...state.conversations };
      delete nextMap[conversationId];
      const nextMsgs = { ...state.messagesByConversation };
      delete nextMsgs[conversationId];
      return {
        conversations: nextMap,
        conversationOrder: sortConversationIds(nextMap),
        messagesByConversation: nextMsgs,
        activeConversationId:
          state.activeConversationId === conversationId
            ? null
            : state.activeConversationId,
      };
    });
  },

  setActiveConversation: (conversationId) => {
    set({ activeConversationId: conversationId });
  },

  loadMessages: async (conversationId) => {
    set((state) => ({
      isLoadingMessages: { ...state.isLoadingMessages, [conversationId]: true },
      messageErrorByConversation: {
        ...state.messageErrorByConversation,
        [conversationId]: null,
      },
    }));
    try {
      const page = await conversationsApi.getMessages(conversationId, { limit: 30 });
      set((state) => {
        const existing = state.messagesByConversation[conversationId] ?? [];
        // Merge fetched history with any WS/optimistic messages received before opening the chat
        const merged = [...page.items];
        for (const msg of existing) {
          if (!merged.some((m) => m.id === msg.id || m.client_id === msg.client_id)) {
            merged.push(msg);
          }
        }
        merged.sort((a, b) => {
          if (a.id > 0 && b.id > 0) return a.id - b.id;
          if (a.id > 0 && b.id <= 0) return -1;
          if (a.id <= 0 && b.id > 0) return 1;
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        });

        const latestPersisted = merged.filter((m) => !m.isOptimistic && m.id > 0);
        const latestId =
          latestPersisted.length > 0
            ? Math.max(
                state.lastSyncedMessageId,
                latestPersisted[latestPersisted.length - 1].id
              )
            : state.lastSyncedMessageId;

        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversationId]: merged,
          },
          hasMoreByConversation: {
            ...state.hasMoreByConversation,
            [conversationId]: page.has_more,
          },
          loadedHistoryByConversation: {
            ...state.loadedHistoryByConversation,
            [conversationId]: true,
          },
          lastSyncedMessageId: latestId,
          isLoadingMessages: { ...state.isLoadingMessages, [conversationId]: false },
          messageErrorByConversation: {
            ...state.messageErrorByConversation,
            [conversationId]: null,
          },
        };
      });
    } catch {
      set((state) => ({
        isLoadingMessages: { ...state.isLoadingMessages, [conversationId]: false },
        messageErrorByConversation: {
          ...state.messageErrorByConversation,
          [conversationId]: "Failed to load message history.",
        },
      }));
    }
  },

  loadOlderMessages: async (conversationId) => {
    const state = get();
    if (state.isLoadingMessages[conversationId]) return;
    if (state.hasMoreByConversation[conversationId] === false) return;

    const existing = state.messagesByConversation[conversationId] ?? [];
    const oldestPersisted = existing.find((m) => !m.isOptimistic && m.id > 0);
    if (!oldestPersisted) return;

    set((s) => ({
      isLoadingMessages: { ...s.isLoadingMessages, [conversationId]: true },
    }));
    try {
      const page = await conversationsApi.getMessages(conversationId, {
        beforeId: oldestPersisted.id,
        limit: 30,
      });
      set((s) => {
        const currentList = s.messagesByConversation[conversationId] ?? [];
        const existingIds = new Set(currentList.map((m) => m.id));
        const olderUnique = page.items.filter((m) => !existingIds.has(m.id));
        return {
          messagesByConversation: {
            ...s.messagesByConversation,
            [conversationId]: [...olderUnique, ...currentList],
          },
          hasMoreByConversation: {
            ...s.hasMoreByConversation,
            [conversationId]: page.has_more,
          },
          isLoadingMessages: { ...s.isLoadingMessages, [conversationId]: false },
        };
      });
    } catch {
      set((s) => ({
        isLoadingMessages: { ...s.isLoadingMessages, [conversationId]: false },
      }));
    }
  },

  uploadAttachment: async (file) => {
    return await uploadsApi.upload(file);
  },

  sendMessage: (conversationId, body, currentUser, replyTo = null, attachment = null) => {
    const trimmed = body.trim();
    if (!trimmed && !attachment) return;

    const clientId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const nowIso = new Date().toISOString();
    const convSeconds = get().conversations[conversationId]?.disappearing_seconds ?? null;
    const optimisticExpiresAt = convSeconds
      ? new Date(Date.now() + convSeconds * 1000).toISOString()
      : null;

    const optimisticMsg: Message = {
      id: -Date.now(),
      conversation_id: conversationId,
      sender_id: currentUser.id,
      client_id: clientId,
      type: "text",
      body: trimmed,
      attachment_url: attachment?.attachment_url ?? null,
      attachment_name: attachment?.attachment_name ?? null,
      attachment_type: attachment?.attachment_type ?? null,
      reply_to_id: replyTo ? replyTo.id : null,
      reply_to: replyTo
        ? {
            id: replyTo.id,
            sender_id: replyTo.sender_id,
            sender_name: replyTo.sender?.display_name || "Message",
            body: replyTo.body || replyTo.attachment_name || "Attachment",
          }
        : null,
      expires_at: optimisticExpiresAt,
      edited_at: null,
      is_deleted: false,
      created_at: nowIso,
      status: "sending",
      sender: {
        id: currentUser.id,
        phone_number: currentUser.phone_number,
        username: currentUser.username,
        display_name: currentUser.display_name,
        avatar_url: currentUser.avatar_url,
        avatar_color: currentUser.avatar_color,
        is_online: true,
        last_seen_at: currentUser.last_seen_at,
      },
      reactions: [],
      isOptimistic: true,
    };

    set((state) => {
      const currentMsgs = state.messagesByConversation[conversationId] ?? [];
      const conv = state.conversations[conversationId];
      const nextConvs = { ...state.conversations };
      if (conv) {
        nextConvs[conversationId] = {
          ...conv,
          last_message: optimisticMsg,
          last_activity_at: nowIso,
        };
      }
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: [...currentMsgs, optimisticMsg],
        },
        conversations: nextConvs,
        conversationOrder: sortConversationIds(nextConvs),
      };
    });

    signalSocket.send("message.send", {
      conversation_id: conversationId,
      client_id: clientId,
      body: trimmed,
      reply_to_id: replyTo ? replyTo.id : null,
      attachment_url: attachment?.attachment_url ?? null,
      attachment_name: attachment?.attachment_name ?? null,
      attachment_type: attachment?.attachment_type ?? null,
    });
  },

  toggleReaction: (messageId, emoji) => {
    signalSocket.send("message.reaction", { message_id: messageId, emoji });
  },

  editMessage: (messageId, body) => {
    const trimmed = body.trim();
    if (!trimmed) return;
    signalSocket.send("message.edit", { message_id: messageId, body: trimmed });
  },

  deleteMessage: (messageId, forEveryone) => {
    set((state) => ({
      pendingDeleteIds: { ...state.pendingDeleteIds, [messageId]: true },
    }));
    signalSocket.send("message.delete", {
      message_id: messageId,
      for_everyone: forEveryone,
    });
  },

  pinMessage: async (conversationId, messageId) => {
    const updated = await conversationsApi.pinMessage(conversationId, messageId);
    get().upsertConversation(updated);
    return updated;
  },

  setDisappearingTimer: async (conversationId, seconds) => {
    const updated = await conversationsApi.setDisappearingTimer(conversationId, seconds);
    get().upsertConversation(updated);
    return updated;
  },

  pruneExpiredMessages: () => {
    const now = Date.now();
    set((state) => {
      let changed = false;
      const nextMessages = { ...state.messagesByConversation };
      for (const [cidStr, list] of Object.entries(nextMessages)) {
        const filtered = list.filter(
          (m) => !m.expires_at || parseUtcDate(m.expires_at).getTime() > now
        );
        if (filtered.length !== list.length) {
          nextMessages[Number(cidStr)] = filtered;
          changed = true;
        }
      }

      const nextConvs = { ...state.conversations };
      for (const [cidStr, conv] of Object.entries(nextConvs)) {
        if (
          conv.last_message?.expires_at &&
          parseUtcDate(conv.last_message.expires_at).getTime() <= now
        ) {
          const remaining = nextMessages[Number(cidStr)] ?? [];
          nextConvs[Number(cidStr)] = {
            ...conv,
            last_message: remaining[remaining.length - 1] ?? null,
          };
          changed = true;
        }
      }

      return changed
        ? { messagesByConversation: nextMessages, conversations: nextConvs }
        : state;
    });
  },

  markConversationRead: async (conversationId, upToMessageId) => {
    const conv = get().conversations[conversationId];
    if (conv) {
      const targetReadId = upToMessageId ?? conv.last_message_id ?? 0;
      set((state) => ({
        lastReadSentByConversation: {
          ...state.lastReadSentByConversation,
          [conversationId]: Math.max(
            state.lastReadSentByConversation[conversationId] ?? 0,
            targetReadId
          ),
        },
        conversations: {
          ...state.conversations,
          [conversationId]: { ...conv, unread_count: 0 },
        },
      }));
    }

    const sentOverSocket = signalSocket.send("message.read", {
      conversation_id: conversationId,
      up_to_message_id: upToMessageId ?? null,
    });

    if (!sentOverSocket) {
      try {
        await conversationsApi.markRead(conversationId, upToMessageId);
      } catch {
        // Ignore transient read errors
      }
    }
  },

  sendTyping: (conversationId, isTyping) => {
    signalSocket.send(isTyping ? "typing.start" : "typing.stop", {
      conversation_id: conversationId,
    });
  },

  syncMissedMessages: async () => {
    const afterId = get().lastSyncedMessageId;
    try {
      const synced = await syncApi.syncAfter(afterId);
      if (synced.messages.length === 0) return;

      set((state) => {
        const nextMessages = { ...state.messagesByConversation };
        const nextConvs = { ...state.conversations };
        let maxId = state.lastSyncedMessageId;

        for (const msg of synced.messages) {
          if (msg.id > maxId) maxId = msg.id;
          const existing = nextMessages[msg.conversation_id] ?? [];
          if (!existing.some((m) => m.id === msg.id || m.client_id === msg.client_id)) {
            nextMessages[msg.conversation_id] = [...existing, msg];
          }
          const conv = nextConvs[msg.conversation_id];
          if (conv) {
            nextConvs[msg.conversation_id] = {
              ...conv,
              last_message: msg,
              last_message_id: msg.id,
              last_activity_at: msg.created_at,
            };
          }
        }

        return {
          messagesByConversation: nextMessages,
          conversations: nextConvs,
          conversationOrder: sortConversationIds(nextConvs),
          lastSyncedMessageId: maxId,
        };
      });
    } catch {
      // Ignore transient sync error
    }
  },

  handleSocketEvent: (event, currentUserId) => {
    if (event.type === "message.ack") {
      const { client_id, message_id, conversation_id, status, created_at, expires_at } = event.data;
      set((state) => {
        const list = state.messagesByConversation[conversation_id] ?? [];
        const updatedList = list.map((msg) =>
          msg.client_id === client_id
            ? {
                ...msg,
                id: message_id,
                created_at,
                expires_at: expires_at ?? msg.expires_at,
                status: maxStatus(msg.status, status),
                isOptimistic: false,
              }
            : msg
        );

        const conv = state.conversations[conversation_id];
        const nextConvs = { ...state.conversations };
        if (conv && conv.last_message?.client_id === client_id) {
          nextConvs[conversation_id] = {
            ...conv,
            last_message_id: message_id,
            last_message: {
              ...conv.last_message,
              id: message_id,
              created_at,
              expires_at: expires_at ?? conv.last_message.expires_at,
              status: maxStatus(conv.last_message.status, status),
              isOptimistic: false,
            },
          };
        }

        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversation_id]: updatedList,
          },
          conversations: nextConvs,
          lastSyncedMessageId: Math.max(state.lastSyncedMessageId, message_id),
        };
      });
      return;
    }

    if (event.type === "message.new") {
      const incoming = event.data.message;
      const cid = incoming.conversation_id;
      const isFromOther =
        incoming.sender_id !== null && incoming.sender_id !== currentUserId;

      if (isFromOther) {
        signalSocket.send("message.delivered", { message_ids: [incoming.id] });
      }

      const convExists = Boolean(get().conversations[cid]);
      if (!convExists) {
        void get().fetchConversations();
      }

      set((state) => {
        const currentList = state.messagesByConversation[cid] ?? [];
        const alreadyIdx = currentList.findIndex(
          (m) => m.id === incoming.id || m.client_id === incoming.client_id
        );
        const updatedList =
          alreadyIdx >= 0
            ? currentList.map((m, idx) => (idx === alreadyIdx ? incoming : m))
            : [...currentList, incoming];

        const nextConvs = { ...state.conversations };
        const conv = nextConvs[cid];
        if (conv) {
          const shouldIncrementUnread =
            isFromOther && state.activeConversationId !== cid;
          nextConvs[cid] = {
            ...conv,
            last_message: incoming,
            last_message_id: incoming.id,
            last_activity_at: incoming.created_at,
            unread_count: shouldIncrementUnread ? conv.unread_count + 1 : conv.unread_count,
          };
        }

        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [cid]: updatedList,
          },
          conversations: nextConvs,
          conversationOrder: sortConversationIds(nextConvs),
          lastSyncedMessageId: Math.max(state.lastSyncedMessageId, incoming.id),
        };
      });
      return;
    }

    if (event.type === "message.status") {
      const { message_id, conversation_id, status } = event.data;
      set((state) => {
        const list = state.messagesByConversation[conversation_id] ?? [];
        const updatedList = list.map((msg) =>
          msg.id === message_id
            ? { ...msg, status: maxStatus(msg.status, status) }
            : msg
        );

        const nextConvs = { ...state.conversations };
        const conv = nextConvs[conversation_id];
        if (conv && conv.last_message?.id === message_id) {
          nextConvs[conversation_id] = {
            ...conv,
            last_message: {
              ...conv.last_message,
              status: maxStatus(conv.last_message.status, status),
            },
          };
        }

        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversation_id]: updatedList,
          },
          conversations: nextConvs,
        };
      });
      return;
    }

    if (event.type === "typing") {
      const { conversation_id, user_id, is_typing } = event.data;
      set((state) => {
        const current = state.typingByConversation[conversation_id] ?? [];
        const nextUsers = is_typing
          ? current.includes(user_id)
            ? current
            : [...current, user_id]
          : current.filter((id) => id !== user_id);

        return {
          typingByConversation: {
            ...state.typingByConversation,
            [conversation_id]: nextUsers,
          },
        };
      });
      return;
    }

    if (event.type === "presence.update") {
      const { user_id, is_online, last_seen_at } = event.data;
      set((state) => {
        const nextConvs = { ...state.conversations };
        for (const [cidStr, conv] of Object.entries(nextConvs)) {
          const cid = Number(cidStr);
          let changed = false;
          let updatedOther = conv.other_user;
          if (conv.other_user && conv.other_user.id === user_id) {
            updatedOther = { ...conv.other_user, is_online, last_seen_at };
            changed = true;
          }
          const updatedMembers = conv.members.map((m) => {
            if (m.user_id === user_id) {
              changed = true;
              return { ...m, user: { ...m.user, is_online, last_seen_at } };
            }
            return m;
          });
          if (changed) {
            nextConvs[cid] = {
              ...conv,
              other_user: updatedOther,
              members: updatedMembers,
            };
          }
        }

        return {
          presenceByUser: {
            ...state.presenceByUser,
            [user_id]: { is_online, last_seen_at },
          },
          conversations: nextConvs,
        };
      });
      return;
    }

    if (event.type === "message.reaction") {
      const { message_id, conversation_id, reactions } = event.data;
      set((state) => {
        const list = state.messagesByConversation[conversation_id] ?? [];
        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversation_id]: list.map((m) =>
              m.id === message_id ? { ...m, reactions } : m
            ),
          },
        };
      });
      return;
    }

    if (event.type === "message.updated") {
      const updated = event.data.message;
      const cid = updated.conversation_id;
      set((state) => {
        const list = state.messagesByConversation[cid] ?? [];
        const conv = state.conversations[cid];
        const nextConvs = { ...state.conversations };
        if (conv) {
          nextConvs[cid] = {
            ...conv,
            last_message:
              conv.last_message?.id === updated.id ? updated : conv.last_message,
            pinned_message:
              conv.pinned_message?.id === updated.id ? updated : conv.pinned_message,
          };
        }
        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [cid]: list.map((m) => (m.id === updated.id ? updated : m)),
          },
          conversations: nextConvs,
        };
      });
      return;
    }

    if (event.type === "message.deleted") {
      const { message_id, conversation_id, for_everyone } = event.data;
      set((state) => {
        const list = state.messagesByConversation[conversation_id] ?? [];
        const nextList = for_everyone
          ? list.map((m) =>
              m.id === message_id
                ? {
                    ...m,
                    is_deleted: true,
                    body: "This message was deleted",
                    attachment_url: null,
                    attachment_name: null,
                    attachment_type: null,
                    reply_to_id: null,
                    reply_to: null,
                    reactions: [],
                  }
                : m
            )
          : list.filter((m) => m.id !== message_id);

        const nextConvs = { ...state.conversations };
        const conv = nextConvs[conversation_id];
        if (conv) {
          let nextLast = conv.last_message;
          if (conv.last_message?.id === message_id) {
            nextLast = for_everyone
              ? {
                  ...conv.last_message,
                  is_deleted: true,
                  body: "This message was deleted",
                  attachment_url: null,
                  attachment_name: null,
                  attachment_type: null,
                }
              : (nextList[nextList.length - 1] ?? null);
          }
          const clearPinned = conv.pinned_message_id === message_id;
          nextConvs[conversation_id] = {
            ...conv,
            last_message: nextLast,
            pinned_message_id: clearPinned ? null : conv.pinned_message_id,
            pinned_message: clearPinned ? null : conv.pinned_message,
          };
        }

        const nextPending = { ...state.pendingDeleteIds };
        delete nextPending[message_id];

        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversation_id]: nextList,
          },
          conversations: nextConvs,
          pendingDeleteIds: nextPending,
        };
      });
      return;
    }

    if (event.type === "conversation.updated") {
      if (event.data.removed && event.data.conversation_id) {
        get().removeConversationLocally(event.data.conversation_id);
      } else if (event.data.conversation) {
        get().upsertConversation(event.data.conversation);
      }
    }
  },

  reset: () => set({ ...initialState }),
}));
