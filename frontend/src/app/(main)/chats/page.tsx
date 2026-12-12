"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

import { ChatPane } from "@/components/chat/ChatPane";
import { AppRail } from "@/components/common/AppRail";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export default function ChatsPage() {
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const fetchContacts = useChatStore((s) => s.fetchContacts);
  const theme = useUiStore((s) => s.theme);
  const toasts = useUiStore((s) => s.toasts);
  const removeToast = useUiStore((s) => s.removeToast);

  useEffect(() => {
    void fetchConversations();
    void fetchContacts();
  }, [fetchConversations, fetchContacts]);

  return (
    <main
      data-theme={theme}
      className="flex h-screen w-screen overflow-hidden"
      style={{
        backgroundColor: "var(--bg-app)",
        color: "var(--text-primary)",
      }}
    >
      <AppRail />
      <Sidebar />
      <ChatPane />

      {toasts.length > 0 && (
        <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-2">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color:
                  toast.variant === "error" ? "#ef4444" : "var(--text-primary)",
              }}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
