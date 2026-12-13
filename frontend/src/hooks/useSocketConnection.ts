"use client";

import { useEffect } from "react";

import { signalSocket } from "@/lib/socket";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useUiStore } from "@/store/uiStore";

/**
 * Connects the singleton WebSocket when authenticated and routes live server
 * events directly into Zustand stores.
 */
export function useSocketConnection(): void {
  const token = useAuthStore((s) => s.token);
  const userId = useAuthStore((s) => s.user?.id ?? null);

  useEffect(() => {
    if (!token || !userId) {
      signalSocket.disconnect();
      return;
    }

    const unsubEvents = signalSocket.subscribe((event) => {
      if (event.type === "error") {
        useUiStore.getState().addToast(event.data.message, "error");
        return;
      }
      if (
        event.type === "message.deleted" &&
        useChatStore.getState().pendingDeleteIds[event.data.message_id]
      ) {
        useUiStore
          .getState()
          .addToast(
            event.data.for_everyone
              ? "Message deleted for everyone"
              : "Message deleted for you",
            "info"
          );
      }
      useChatStore.getState().handleSocketEvent(event, userId);
    });

    const unsubStatus = signalSocket.onStatusChange((status) => {
      useUiStore.getState().setSocketStatus(status);
    });

    const unsubReconnect = signalSocket.onReconnect(() => {
      void useChatStore.getState().syncMissedMessages();
    });

    signalSocket.connect(token);

    return () => {
      unsubEvents();
      unsubStatus();
      unsubReconnect();
      signalSocket.disconnect();
    };
  }, [token, userId]);
}
