"use client";

import { Clock } from "lucide-react";

import type { MessageStatus } from "@/types";

interface MessageTicksProps {
  status: MessageStatus;
  onSentBubble?: boolean;
}

export function MessageTicks({ status, onSentBubble = true }: MessageTicksProps) {
  const strokeColor = onSentBubble
    ? "rgba(255, 255, 255, 0.85)"
    : "var(--text-secondary)";
  const readFill = onSentBubble ? "#ffffff" : "var(--accent-blue)";
  const readCheckColor = onSentBubble ? "var(--bg-bubble-sent)" : "#ffffff";

  if (status === "sending") {
    return (
      <Clock
        aria-label="Sending"
        className="h-3.5 w-3.5 shrink-0"
        style={{ color: strokeColor }}
      />
    );
  }

  if (status === "sent") {
    return (
      <svg
        aria-label="Sent"
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 shrink-0"
        fill="none"
      >
        <circle cx="8" cy="8" r="6" stroke={strokeColor} strokeWidth="1.4" />
        <path
          d="M5.4 8.1l1.8 1.8 3.5-3.6"
          stroke={strokeColor}
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === "delivered") {
    return (
      <svg
        aria-label="Delivered"
        viewBox="0 0 22 16"
        className="h-3.5 w-5 shrink-0"
        fill="none"
      >
        <circle cx="7.5" cy="8" r="5.5" stroke={strokeColor} strokeWidth="1.35" />
        <path
          d="M5.2 8.1l1.5 1.5 3-3"
          stroke={strokeColor}
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="14.5"
          cy="8"
          r="5.5"
          fill={onSentBubble ? "var(--bg-bubble-sent)" : "var(--bg-sidebar)"}
          stroke={strokeColor}
          strokeWidth="1.35"
        />
        <path
          d="M12.2 8.1l1.5 1.5 3-3"
          stroke={strokeColor}
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-label="Read"
      viewBox="0 0 22 16"
      className="h-3.5 w-5 shrink-0"
      fill="none"
    >
      <circle cx="7.5" cy="8" r="5.5" fill={readFill} />
      <path
        d="M5.2 8.1l1.5 1.5 3-3"
        stroke={readCheckColor}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="14.5"
        cy="8"
        r="5.5"
        fill={readFill}
        stroke={onSentBubble ? "var(--bg-bubble-sent)" : "var(--bg-sidebar)"}
        strokeWidth="1.1"
      />
      <path
        d="M12.2 8.1l1.5 1.5 3-3"
        stroke={readCheckColor}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
