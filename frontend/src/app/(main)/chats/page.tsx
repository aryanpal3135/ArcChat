"use client";

import { useEffect } from "react";
import { LogOut, MessageSquare, Wifi } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export default function ChatsPlaceholderPage() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const socketStatus = useUiStore((s) => s.socketStatus);
  const conversationOrder = useChatStore((s) => s.conversationOrder);
  const conversations = useChatStore((s) => s.conversations);
  const fetchConversations = useChatStore((s) => s.fetchConversations);

  useEffect(() => {
    void fetchConversations();
  }, [fetchConversations]);

  if (!user) return null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <Avatar
              name={getDisplayName(user)}
              color={user.avatar_color}
              imageUrl={user.avatar_url}
              size="lg"
              isOnline={socketStatus === "connected"}
            />
            <div>
              <h1 className="text-lg font-semibold text-slate-900">{getDisplayName(user)}</h1>
              <p className="text-xs text-slate-500">
                {user.phone_number || `@${user.username}`} &middot; {user.about}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-2 text-slate-700">
            <Wifi className="h-4 w-4 text-blue-600" />
            WebSocket status
          </span>
          <span className="font-medium capitalize text-slate-900">{socketStatus}</span>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <MessageSquare className="h-3.5 w-3.5" />
            Loaded Conversations ({conversationOrder.length})
          </div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
            {conversationOrder.map((cid) => {
              const conv = conversations[cid];
              const title =
                conv.type === "group"
                  ? conv.name || "Group"
                  : getDisplayName(conv.other_user);
              return (
                <li key={cid} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <span className="font-medium text-slate-800">{title}</span>
                  <span className="text-xs text-slate-500">
                    {conv.unread_count > 0 ? `${conv.unread_count} unread` : "Read"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </main>
  );
}
