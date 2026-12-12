import type {
  AttachmentPayload,
  AuthResponse,
  Contact,
  Conversation,
  MessagePage,
  SyncResponse,
  User,
} from "@/types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
const TOKEN_STORAGE_KEY = "signal_auth_token";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getSavedToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function saveToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  tokenOverride?: string | null
): Promise<T> {
  const token = tokenOverride !== undefined ? tokenOverride : getSavedToken();
  const headers = new Headers(options.headers);

  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errorBody = await response.json();
      if (typeof errorBody?.detail === "string") {
        message = errorBody.detail;
      } else if (Array.isArray(errorBody?.detail) && errorBody.detail[0]?.msg) {
        message = errorBody.detail[0].msg;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const authApi = {
  requestOtp(payload: { phone_number?: string; username?: string }) {
    return apiFetch<{ message: string }>("/auth/request-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  verifyOtp(payload: { phone_number?: string; username?: string; otp: string }) {
    return apiFetch<AuthResponse>("/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  getMe(token?: string) {
    return apiFetch<User>("/me", { method: "GET" }, token);
  },
  updateMe(payload: {
    display_name?: string;
    about?: string;
    username?: string | null;
    avatar_url?: string | null;
    avatar_color?: string;
  }) {
    return apiFetch<User>("/me", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};

export const usersApi = {
  search(query: string) {
    return apiFetch<User[]>(`/users/search?q=${encodeURIComponent(query)}`);
  },
};

export const contactsApi = {
  list() {
    return apiFetch<Contact[]>("/contacts");
  },
  add(payload: {
    contact_user_id?: number;
    phone_number?: string;
    username?: string;
    nickname?: string;
  }) {
    return apiFetch<Contact>("/contacts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  remove(contactId: number) {
    return apiFetch<{ deleted: boolean; id: number }>(`/contacts/${contactId}`, {
      method: "DELETE",
    });
  },
};

export const conversationsApi = {
  list() {
    return apiFetch<Conversation[]>("/conversations");
  },
  getOrCreateDirect(userId: number) {
    return apiFetch<Conversation>("/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    });
  },
  createGroup(payload: { name: string; member_ids: number[] }) {
    return apiFetch<Conversation>("/conversations/group", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  renameGroup(conversationId: number, name: string) {
    return apiFetch<Conversation>(`/conversations/${conversationId}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
  },
  addMembers(conversationId: number, userIds: number[]) {
    return apiFetch<Conversation>(`/conversations/${conversationId}/members`, {
      method: "POST",
      body: JSON.stringify({ user_ids: userIds }),
    });
  },
  removeMember(conversationId: number, userId: number) {
    return apiFetch<{ removed: boolean; conversation_id: number; user_id: number }>(
      `/conversations/${conversationId}/members/${userId}`,
      { method: "DELETE" }
    );
  },
  updateMemberRole(conversationId: number, userId: number, role: "admin" | "member") {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/members/${userId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }
    );
  },
  setDisappearingTimer(conversationId: number, seconds: number | null) {
    return apiFetch<Conversation>(`/conversations/${conversationId}/disappearing`, {
      method: "PATCH",
      body: JSON.stringify({ seconds }),
    });
  },
  pinMessage(conversationId: number, messageId: number | null) {
    return apiFetch<Conversation>(`/conversations/${conversationId}/pin`, {
      method: "PATCH",
      body: JSON.stringify({ message_id: messageId }),
    });
  },
  getDetail(conversationId: number) {
    return apiFetch<Conversation>(`/conversations/${conversationId}`);
  },
  getMessages(conversationId: number, params?: { beforeId?: number; limit?: number }) {
    const search = new URLSearchParams();
    if (params?.beforeId) search.set("before_id", String(params.beforeId));
    if (params?.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return apiFetch<MessagePage>(
      `/conversations/${conversationId}/messages${qs ? `?${qs}` : ""}`
    );
  },
  markRead(conversationId: number, upToMessageId?: number) {
    return apiFetch<{ conversation_id: number; last_read_message_id: number | null }>(
      `/conversations/${conversationId}/read`,
      {
        method: "POST",
        body: JSON.stringify({ up_to_message_id: upToMessageId ?? null }),
      }
    );
  },
};

export const syncApi = {
  syncAfter(afterMessageId: number) {
    return apiFetch<SyncResponse>(`/sync?after_message_id=${afterMessageId}`);
  },
};

export const uploadsApi = {
  upload(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<AttachmentPayload>("/uploads", {
      method: "POST",
      body: formData,
    });
  },
};
