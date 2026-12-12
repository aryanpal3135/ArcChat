"use client";

import { Lock, ShieldCheck } from "lucide-react";

import { ModalShell } from "@/components/modals/ModalShell";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

export function EncryptionInfoModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const activeConversationId = useChatStore((s) => s.activeConversationId);

  // Deterministic visual safety number placeholder derived from conversation id
  const seed = (activeConversationId ?? 1) * 7919;
  const blocks = Array.from({ length: 12 }, (_, i) =>
    String(((seed * (i + 3) + 104729) % 90000) + 10000)
  );

  return (
    <ModalShell title="End-to-End Encryption" onClose={closeModal}>
      <div className="flex flex-col items-center text-center">
        <div
          className="mb-3 flex h-14 w-14 items-center justify-center rounded-full"
          style={{
            backgroundColor: "var(--bg-selected)",
            color: "var(--accent-blue)",
          }}
        >
          <ShieldCheck className="h-7 w-7" />
        </div>

        <h4 className="text-base font-semibold">Messages are secured</h4>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          This clone simulates Signal&apos;s end-to-end encryption UX. Messages are stored in
          plain text on the SQLite backend per assignment specifications.
        </p>

        <div
          className="mt-4 w-full rounded-xl border p-3.5"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            className="mb-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: "var(--text-secondary)" }}
          >
            <Lock className="h-3 w-3" />
            Simulated Safety Number
          </div>
          <div className="grid grid-cols-4 gap-2 font-mono text-xs">
            {blocks.map((block, idx) => (
              <span key={idx}>{block}</span>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={closeModal}
          className="mt-5 rounded-xl px-5 py-2 text-sm font-medium text-white"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          Done
        </button>
      </div>
    </ModalShell>
  );
}
