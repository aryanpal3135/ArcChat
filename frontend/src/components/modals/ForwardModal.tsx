"use client";

import { SendHorizontal } from "lucide-react";

import { Avatar } from "@/components/common/Avatar";
import { ModalShell } from "@/components/modals/ModalShell";
import { getDisplayName } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export function ForwardModal() {
  const user = useAuthStore((s) => s.user);
  const forwardMessage = useUiStore((s) => s.forwardMessage);
  const closeModal = useUiStore((s) => s.closeModal);
  const addToast = useUiStore((s) => s.addToast);

  const conversations = useChatStore((s) => s.conversations);
  const conversationOrder = useChatStore((s) => s.conversationOrder);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const setActiveConversation = useChatStore((s) => s.setActiveConversation);

  if (!user || !forwardMessage) return null;

  function handleForward(conversationId: number, title: string) {
    if (!user || !forwardMessage) return;
    sendMessage(conversationId, forwardMessage.body, user);
    setActiveConversation(conversationId);
    addToast(`Forwarded to ${title}`, "success");
    closeModal();
  }

  return (
    <ModalShell title="Forward Message" onClose={closeModal}>
      <div
        className="mb-4 rounded-xl border-l-4 px-3 py-2 text-xs"
        style={{
          backgroundColor: "var(--bg-sidebar)",
          borderColor: "var(--accent-blue)",
        }}
      >
        <p className="truncate font-medium">{forwardMessage.body}</p>
      </div>

      <p
        className="mb-2 text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: "var(--text-secondary)" }}
      >
        Select a chat
      </p>

      <div className="space-y-1">
        {conversationOrder.map((cid) => {
          const conv = conversations[cid];
          if (!conv) return null;
          const isGroup = conv.type === "group";
          const title = isGroup
            ? conv.name || "Group"
            : getDisplayName(conv.other_user);

          return (
            <button
              key={cid}
              type="button"
              onClick={() => handleForward(cid, title)}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition hover:opacity-85"
              style={{ backgroundColor: "transparent" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--bg-surface-hover)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar
                  name={title}
                  color={isGroup ? "indigo" : conv.other_user?.avatar_color}
                  imageUrl={isGroup ? conv.avatar_url : conv.other_user?.avatar_url}
                  size="sm"
                />
                <span className="truncate text-sm font-medium">{title}</span>
              </div>
              <SendHorizontal
                className="h-4 w-4 shrink-0"
                style={{ color: "var(--accent-blue)" }}
              />
            </button>
          );
        })}
      </div>
    </ModalShell>
  );
}
