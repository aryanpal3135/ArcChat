"use client";

import { Sparkles } from "lucide-react";

import { ModalShell } from "@/components/modals/ModalShell";
import { useUiStore } from "@/store/uiStore";

export function ComingSoonModal() {
  const title = useUiStore((s) => s.comingSoonTitle) || "Feature";
  const description =
    useUiStore((s) => s.comingSoonDescription) ||
    "This Signal feature is mocked as a placeholder for this release.";
  const closeModal = useUiStore((s) => s.closeModal);

  return (
    <ModalShell title={title} onClose={closeModal}>
      <div className="flex flex-col items-center py-4 text-center">
        <div
          className="mb-3 flex h-14 w-14 items-center justify-center rounded-full"
          style={{
            backgroundColor: "var(--bg-selected)",
            color: "var(--accent-blue)",
          }}
        >
          <Sparkles className="h-7 w-7" />
        </div>
        <h4 className="text-base font-semibold">Coming Soon</h4>
        <p className="mt-1.5 max-w-xs text-sm" style={{ color: "var(--text-secondary)" }}>
          {description}
        </p>
        <button
          type="button"
          onClick={closeModal}
          className="mt-5 rounded-xl px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          Got it
        </button>
      </div>
    </ModalShell>
  );
}
