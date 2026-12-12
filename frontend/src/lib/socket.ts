import type { ServerWsEvent, SocketConnectionStatus } from "@/types";

function resolveWsBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
  // Automatically map https:// -> wss:// and http:// -> ws:// in production deploys
  return `${apiUrl.replace(/^http/i, "ws").replace(/\/$/, "")}/ws`;
}

const WS_BASE_URL = resolveWsBaseUrl();

type EventListener = (event: ServerWsEvent) => void;
type StatusListener = (status: SocketConnectionStatus) => void;

class SignalSocketClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private manuallyClosed = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private hasConnectedOnce = false;

  private eventListeners = new Set<EventListener>();
  private statusListeners = new Set<StatusListener>();
  private reconnectListeners = new Set<() => void>();
  private status: SocketConnectionStatus = "disconnected";

  connect(token: string): void {
    // Avoid opening duplicate sockets for the same token
    if (
      this.ws &&
      this.token === token &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.token = token;
    this.manuallyClosed = false;
    this.clearTimers();
    this.openSocket(false);
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.token = null;
    this.hasConnectedOnce = false;
    this.reconnectAttempt = 0;
    this.clearTimers();

    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.setStatus("disconnected");
  }

  send(type: string, data: Record<string, unknown> = {}): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify({ type, data }));
    return true;
  }

  subscribe(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  private openSocket(isReconnect: boolean): void {
    if (!this.token) return;

    this.setStatus(isReconnect ? "reconnecting" : "connecting");
    const url = `${WS_BASE_URL}?token=${encodeURIComponent(this.token)}`;
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      const wasReconnect = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      this.reconnectAttempt = 0;
      this.setStatus("connected");
      this.startHeartbeat();

      if (wasReconnect) {
        this.reconnectListeners.forEach((cb) => cb());
      }
    };

    socket.onmessage = (messageEvent) => {
      try {
        const parsed = JSON.parse(messageEvent.data) as ServerWsEvent;
        this.eventListeners.forEach((listener) => listener(parsed));
      } catch {
        // Ignore malformed server frames
      }
    };

    socket.onerror = () => {
      // Browser fires onclose right after onerror, which handles backoff reconnect
    };

    socket.onclose = () => {
      this.stopHeartbeat();
      if (this.ws === socket) {
        this.ws = null;
      }
      if (this.manuallyClosed || !this.token) {
        this.setStatus("disconnected");
        return;
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    this.setStatus("reconnecting");
    // Exponential backoff: 1s, 2s, 4s, 8s, max 15s
    const delayMs = Math.min(1000 * 2 ** this.reconnectAttempt, 15000);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.openSocket(true);
    }, delayMs);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.send("ping", {});
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setStatus(next: SocketConnectionStatus): void {
    this.status = next;
    this.statusListeners.forEach((listener) => listener(next));
  }
}

export const signalSocket = new SignalSocketClient();
