"use client";

import { ChangeEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { FileText, Paperclip, SendHorizontal, Smile, X } from "lucide-react";

import { API_BASE_URL, ApiError } from "@/lib/api";
import { getDisplayName } from "@/lib/format";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";
import type { AttachmentPayload, Message } from "@/types";

interface ComposerProps {
  conversationId: number;
  replyTo: Message | null;
  editingMessage: Message | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (messageId: number, body: string) => void;
  onSend: (body: string, attachment?: AttachmentPayload | null) => void;
  onTypingChange: (isTyping: boolean) => void;
}

export function Composer({
  conversationId,
  replyTo,
  editingMessage,
  onCancelReply,
  onCancelEdit,
  onSaveEdit,
  onSend,
  onTypingChange,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<AttachmentPayload | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const isTypingRef = useRef(false);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const uploadAttachment = useChatStore((s) => s.uploadAttachment);
  const addToast = useUiStore((s) => s.addToast);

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

  // Clear draft typing state & pending attachment whenever switching conversations
  useEffect(() => {
    setText("");
    setAttachment(null);
    textareaRef.current?.focus();
    return () => {
      stopTypingNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.body);
      setAttachment(null);
      textareaRef.current?.focus();
    }
  }, [editingMessage]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsUploading(true);
    try {
      const uploaded = await uploadAttachment(file);
      setAttachment(uploaded);
    } catch (err) {
      addToast(
        err instanceof ApiError ? err.message : "Failed to upload attachment",
        "error"
      );
    } finally {
      setIsUploading(false);
    }
  }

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
    if (editingMessage) {
      if (!trimmed) return;
      stopTypingNow();
      onSaveEdit(editingMessage.id, trimmed);
      setText("");
      return;
    }
    if ((!trimmed && !attachment) || isUploading) return;
    stopTypingNow();
    onSend(trimmed, attachment);
    setText("");
    setAttachment(null);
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
      {editingMessage && (
        <div
          className="mb-2 flex items-center justify-between rounded-xl border-l-4 px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--accent-blue)",
          }}
        >
          <div className="min-w-0">
            <p className="font-semibold" style={{ color: "var(--accent-blue)" }}>
              Editing message
            </p>
            <p className="truncate" style={{ color: "var(--text-secondary)" }}>
              {editingMessage.body}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCancelEdit();
              setText("");
            }}
            aria-label="Cancel edit"
            className="ml-2 shrink-0 rounded-full p-1 hover:opacity-75"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!editingMessage && replyTo && (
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

      {attachment && (
        <div
          className="mb-2 flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {attachment.attachment_type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`${API_BASE_URL}${attachment.attachment_url}`}
                alt={attachment.attachment_name}
                className="h-10 w-10 rounded-lg object-cover"
              />
            ) : (
              <FileText className="h-5 w-5 shrink-0" style={{ color: "var(--accent-blue)" }} />
            )}
            <span className="truncate font-medium">{attachment.attachment_name}</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            aria-label="Remove attachment"
            className="ml-2 rounded-full p-1 hover:opacity-75"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-2.5">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => void handleFileSelect(e)}
        />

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
            placeholder={isUploading ? "Uploading..." : "Message"}
            className="max-h-32 flex-1 resize-none bg-transparent py-0.5 text-sm leading-6 outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            title="Attach image or file"
            aria-label="Attach image or file"
            className="mb-1 shrink-0 transition hover:opacity-80 disabled:opacity-40"
            style={{ color: "var(--text-secondary)" }}
          >
            <Paperclip className="h-4.5 w-4.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={submitMessage}
          disabled={(!text.trim() && !attachment) || isUploading}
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
