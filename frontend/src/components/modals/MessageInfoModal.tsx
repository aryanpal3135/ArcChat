"use client";

import { MessageTicks } from "@/components/chat/MessageTicks";
import { ModalShell } from "@/components/modals/ModalShell";
import { getDisplayName } from "@/lib/format";
import { useUiStore } from "@/store/uiStore";

export function MessageInfoModal() {
  const message = useUiStore((s) => s.inspectedMessage);
  const closeModal = useUiStore((s) => s.closeModal);

  if (!message) return null;

  return (
    <ModalShell title="Message Info" onClose={closeModal}>
      <div className="space-y-4">
        <div
          className="rounded-xl p-3 text-sm"
          style={{ backgroundColor: "var(--bg-sidebar)" }}
        >
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </div>

        <dl className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <dt style={{ color: "var(--text-secondary)" }}>From</dt>
            <dd className="font-medium">{getDisplayName(message.sender)}</dd>
          </div>

          <div className="flex items-center justify-between">
            <dt style={{ color: "var(--text-secondary)" }}>Sent</dt>
            <dd className="font-medium">
              {new Date(message.created_at).toLocaleString()}
            </dd>
          </div>

          <div className="flex items-center justify-between">
            <dt style={{ color: "var(--text-secondary)" }}>Status</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium capitalize">
              <MessageTicks status={message.status} onSentBubble={false} />
              {message.status}
            </dd>
          </div>
        </dl>
      </div>
    </ModalShell>
  );
}
