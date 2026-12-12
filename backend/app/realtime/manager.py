from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    """Tracks active WebSocket connections per user (supports multiple open tabs)."""

    def __init__(self) -> None:
        # Maps user_id -> set of active WebSocket connections for that user
        self.active_connections: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: int, websocket: WebSocket) -> bool:
        """Accept a verified WebSocket and return True if this is the user's first tab."""
        await websocket.accept()
        was_offline = len(self.active_connections[user_id]) == 0
        self.active_connections[user_id].add(websocket)
        return was_offline

    def disconnect(self, user_id: int, websocket: WebSocket) -> bool:
        """Remove a closed WebSocket and return True if the user now has zero sockets."""
        sockets = self.active_connections.get(user_id)
        if not sockets:
            return False

        sockets.discard(websocket)
        if not sockets:
            del self.active_connections[user_id]
            return True
        return False

    async def send_to_socket(self, websocket: WebSocket, event_type: str, data: Any) -> bool:
        """Send one JSON event to a single WebSocket, returning False if sending failed."""
        payload = {"type": event_type, "data": data}
        try:
            await websocket.send_json(payload)
            return True
        except Exception:
            return False

    async def send_to_user(
        self,
        user_id: int,
        event_type: str,
        data: Any,
        exclude_socket: WebSocket | None = None,
    ) -> None:
        """Send an event to every active tab of a single user."""
        sockets = list(self.active_connections.get(user_id, ()))
        for ws in sockets:
            if exclude_socket is not None and ws is exclude_socket:
                continue
            ok = await self.send_to_socket(ws, event_type, data)
            if not ok:
                self.disconnect(user_id, ws)

    async def broadcast_to_users(
        self,
        user_ids: list[int] | set[int],
        event_type: str,
        data: Any,
        exclude_socket: WebSocket | None = None,
    ) -> None:
        """Send an event to all active sockets across a list of users."""
        for uid in set(user_ids):
            await self.send_to_user(uid, event_type, data, exclude_socket=exclude_socket)

    async def push_status_events(self, status_events: list[dict]) -> None:
        """Forward message.status updates to each affected message's sender."""
        for event in status_events:
            await self.send_to_user(
                event["sender_id"],
                "message.status",
                {
                    "message_id": event["message_id"],
                    "conversation_id": event["conversation_id"],
                    "status": event["status"],
                    "user_id": event["user_id"],
                },
            )


# Shared singleton used by the /ws handler and REST triggers (e.g. group updates)
manager = ConnectionManager()
