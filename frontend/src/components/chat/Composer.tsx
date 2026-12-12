"use client";

import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { SendHorizontal, Smile, X } from "lucide-react";

import { getDisplayName } from "@/lib/format";
import type { Message } from "@/types";

interface ComposerProps {
  conversationId: number;
  replyTo: Message | null;
  onCancelReply: () => void;
  onSend: (body: string) => void;
  onTypingChange: (isTyping: boolean) => void;
}

export function Composer({
  conversationId,
  replyTo,
  onCancelReply,
  onSend,
  onTypingChange,
}: ComposerProps) {
  const [text, setText] = useState("");
  const isTypingRef = useRef(false);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function stopTypingNow() {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  }

  // Clear draft typing state whenever switching conversations or unmounting
  useEffect(() => {
    setText("");
    textareaRef.current?.focus();
    return () => {
      stopTypingNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  function handleChange(value: string) {
    setText(value);

    if (!value.trim()) {
      stopTypingNow();
      return;
    }

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onTypingChange(true);
    }

    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
    }
    stopTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
      stopTimerRef.current = null;
      onTypingChange(false);
    }, 2000);
  }

  function submitMessage() {
    const trimmed = text.trim();
    if (!trimmed) return;
    stopTypingNow();
    onSend(trimmed);
    setText("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  }

  return (
    <div
      className="shrink-0 border-t px-4 py-3 sm:px-6"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {replyTo && (
        <div
          className="mb-2 flex items-center justify-between rounded-xl border-l-4 px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--accent-blue)",
          }}
        >
          <div className="min-w-0">
            <p className="font-semibold" style={{ color: "var(--accent-blue)" }}>
              Replying to {getDisplayName(replyTo.sender)}
            </p>
            <p className="truncate" style={{ color: "var(--text-secondary)" }}>
              {replyTo.body}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="ml-2 shrink-0 rounded-full p-1 hover:opacity-75"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-2.5">
        <div
          className="flex flex-1 items-end gap-2 rounded-3xl px-4 py-2"
          style={{ backgroundColor: "var(--bg-input)" }}
        >
          <Smile
            className="mb-1 h-5 w-5 shrink-0 opacity-60"
            style={{ color: "var(--text-secondary)" }}
          />
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={stopTypingNow}
            placeholder="Message"
            className="max-h-32 flex-1 resize-none bg-transparent py-0.5 text-sm leading-6 outline-none"
            style={{ color: "var(--text-primary)" }}
          />
        </div>

        <button
          type="button"
          onClick={submitMessage}
          disabled={!text.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          style={{ backgroundColor: "var(--accent-blue)" }}
        >
          <SendHorizontal className="h-4.5 w-4.5" />
        </button>
      </div>
    </div>
  );
}
