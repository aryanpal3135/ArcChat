export type MessageStatus = "sending" | "sent" | "delivered" | "read";

export interface User {
  id: number;
  phone_number: string | null;
  username: string | null;
  display_name: string;
  about: string;
  avatar_url: string | null;
  avatar_color: string;
  is_online: boolean;
  last_seen_at: string | null;
  created_at: string;
}

export interface UserBrief {
  id: number;
  phone_number: string | null;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  is_online: boolean;
  last_seen_at: string | null;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  is_new_user: boolean;
  user: User;
}

export interface Contact {
  id: number;
  contact_user_id: number;
  nickname: string | null;
  created_at: string;
  contact_user: User;
}

export interface ReplyPreview {
  id: number;
  sender_id: number | null;
  sender_name: string;
  body: string;
}

export interface MessageReaction {
  user_id: number;
  emoji: string;
}

export interface AttachmentPayload {
  attachment_url: string;
  attachment_name: string;
  attachment_type: string;
}

export interface Message {
  id: number;
  conversation_id: number;
  sender_id: number | null;
  client_id: string;
  type: "text" | "system";
  body: string;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  reply_to_id: number | null;
  reply_to: ReplyPreview | null;
  expires_at: string | null;
  edited_at: string | null;
  is_deleted: boolean;
  created_at: string;
  status: MessageStatus;
  sender: UserBrief | null;
  reactions: MessageReaction[];
  // Client-only temporary ID before server ack resolves
  isOptimistic?: boolean;
}

export interface MessagePage {
  items: Message[];
  has_more: boolean;
}

export interface ConversationMember {
  id: number;
  user_id: number;
  role: "admin" | "member";
  last_read_message_id: number | null;
  joined_at: string;
  left_at: string | null;
  user: UserBrief;
}

export interface Conversation {
  id: number;
  type: "direct" | "group";
  direct_key: string | null;
  name: string | null;
  avatar_url: string | null;
  disappearing_seconds: number | null;
  created_by: number;
  last_message_id: number | null;
  pinned_message_id: number | null;
  last_activity_at: string;
  created_at: string;
  unread_count: number;
  last_message: Message | null;
  pinned_message: Message | null;
  other_user: UserBrief | null;
  members: ConversationMember[];
}

export interface SyncResponse {
  messages: Message[];
  latest_message_id: number;
  has_more: boolean;
}

export interface PresenceState {
  is_online: boolean;
  last_seen_at: string | null;
}

export type ServerWsEvent =
  | {
      type: "message.ack";
      data: {
        client_id: string;
        message_id: number;
        conversation_id: number;
        status: MessageStatus;
        created_at: string;
        expires_at?: string | null;
      };
    }
  | {
      type: "message.new";
      data: {
        message: Message;
      };
    }
  | {
      type: "message.status";
      data: {
        message_id: number;
        conversation_id: number;
        status: MessageStatus;
        user_id: number;
      };
    }
  | {
      type: "message.reaction";
      data: {
        message_id: number;
        conversation_id: number;
        reactions: MessageReaction[];
      };
    }
  | {
      type: "message.updated";
      data: {
        message: Message;
      };
    }
  | {
      type: "message.deleted";
      data: {
        message_id: number;
        conversation_id: number;
        for_everyone: boolean;
      };
    }
  | {
      type: "typing";
      data: {
        conversation_id: number;
        user_id: number;
        is_typing: boolean;
      };
    }
  | {
      type: "presence.update";
      data: {
        user_id: number;
        is_online: boolean;
        last_seen_at: string | null;
      };
    }
  | {
      type: "conversation.updated";
      data: {
        conversation?: Conversation;
        conversation_id?: number;
        removed?: boolean;
      };
    }
  | {
      type: "pong";
      data: Record<string, never>;
    }
  | {
      type: "error";
      data: {
        code: string;
        message: string;
      };
    };

export type SocketConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

export type ModalType =
  | "new-chat"
  | "add-contact"
  | "new-group"
  | "group-info"
  | "coming-soon"
  | "encryption-info"
  | "message-info"
  | "forward-message"
  | "delete-message"
  | "disappearing-messages"
  | null;

export interface ToastItem {
  id: string;
  message: string;
  variant: "info" | "success" | "error";
}
