"use client";

import { Check, CheckCheck, Clock } from "lucide-react";

import type { MessageStatus } from "@/types";

interface MessageTicksProps {
  status: MessageStatus;
  onSentBubble?: boolean;
}

export function MessageTicks({ status, onSentBubble = true }: MessageTicksProps) {
  if (status === "sending") {
    return (
      <Clock
        aria-label="Sending"
        className="h-3.5 w-3.5 shrink-0"
        style={{
          color: onSentBubble ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
        }}
      />
    );
  }

  if (status === "sent") {
    return (
      <Check
        aria-label="Sent"
        className="h-3.5 w-3.5 shrink-0"
        style={{
          color: onSentBubble ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
        }}
      />
    );
  }

  if (status === "delivered") {
    return (
      <CheckCheck
        aria-label="Delivered"
        className="h-3.5 w-3.5 shrink-0"
        style={{
          color: onSentBubble ? "var(--text-on-sent-muted)" : "var(--text-secondary)",
        }}
      />
    );
  }

  // 'read': crisp bright highlight inside blue bubble, or accent blue in sidebar list
  return (
    <CheckCheck
      aria-label="Read"
      className="h-3.5 w-3.5 shrink-0"
      style={{
        color: onSentBubble ? "#ffffff" : "var(--accent-blue)",
      }}
    />
  );
}
