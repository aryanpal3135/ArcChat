"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

import { ChatPane } from "@/components/chat/ChatPane";
import { AppRail } from "@/components/common/AppRail";
import { AddContactModal } from "@/components/modals/AddContactModal";
import { GroupInfoModal } from "@/components/modals/GroupInfoModal";
import { NewChatModal } from "@/components/modals/NewChatModal";
import { NewGroupModal } from "@/components/modals/NewGroupModal";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export default function ChatsPage() {
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const fetchContacts = useChatStore((s) => s.fetchContacts);
  const theme = useUiStore((s) => s.theme);
  const activeModal = useUiStore((s) => s.activeModal);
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

      {activeModal === "new-chat" && <NewChatModal />}
      {activeModal === "add-contact" && <AddContactModal />}
      {activeModal === "new-group" && <NewGroupModal />}
      {activeModal === "group-info" && <GroupInfoModal />}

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
