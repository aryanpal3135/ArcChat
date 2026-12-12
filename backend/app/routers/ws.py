from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.core.deps import open_db_session
from app.core.security import decode_access_token
from app.models.user import User
from app.realtime.manager import manager
from app.services import conversation_service, message_service

router = APIRouter(tags=["realtime"])


async def _handle_client_event(websocket: WebSocket, user_id: int, payload: dict) -> None:
    event_type = payload.get("type")
    data = payload.get("data")
    if not isinstance(data, dict):
        data = {}

    if event_type == "ping":
        await manager.send_to_socket(websocket, "pong", {})
        return

    if event_type == "message.send":
        conversation_id = data.get("conversation_id")
        client_id = data.get("client_id")
        body = data.get("body", "")
        reply_to_id = data.get("reply_to_id")
        attachment_url = data.get("attachment_url")
        attachment_name = data.get("attachment_name")
        attachment_type = data.get("attachment_type")

        if (
            not isinstance(conversation_id, int)
            or not isinstance(client_id, str)
            or not isinstance(body, str)
        ):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.send requires conversation_id, client_id, and body"},
            )
            return

        with open_db_session(websocket.app) as db:
            sender = db.get(User, user_id)
            if sender is None:
                return
            try:
                msg_out, member_ids, already_existed = message_service.send_message(
                    db,
                    sender=sender,
                    conversation_id=conversation_id,
                    client_id=client_id,
                    body=body,
                    reply_to_id=reply_to_id,
                    attachment_url=attachment_url if isinstance(attachment_url, str) else None,
                    attachment_name=attachment_name if isinstance(attachment_name, str) else None,
                    attachment_type=attachment_type if isinstance(attachment_type, str) else None,
                )
            except HTTPException as exc:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "message_send_failed", "message": str(exc.detail)},
                )
                return

        await manager.send_to_socket(
            websocket,
            "message.ack",
            {
                "client_id": msg_out.client_id,
                "message_id": msg_out.id,
                "conversation_id": msg_out.conversation_id,
                "status": msg_out.status,
                "created_at": msg_out.created_at.isoformat(),
                "expires_at": msg_out.expires_at.isoformat() if msg_out.expires_at else None,
            },
        )
        if not already_existed:
            # Broadcast to other members and any other open tabs of the sender
            await manager.broadcast_to_users(
                member_ids,
                "message.new",
                {"message": msg_out.model_dump(mode="json")},
                exclude_socket=websocket,
            )
        return

    if event_type == "message.delivered":
        message_ids = data.get("message_ids")
        if not isinstance(message_ids, list):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.delivered requires message_ids[]"},
            )
            return

        with open_db_session(websocket.app) as db:
            status_events = message_service.mark_delivered(db, user_id, message_ids)

        await manager.push_status_events(status_events)
        return

    if event_type == "message.read":
        conversation_id = data.get("conversation_id")
        up_to_message_id = data.get("up_to_message_id")
        if not isinstance(conversation_id, int):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.read requires conversation_id"},
            )
            return

        with open_db_session(websocket.app) as db:
            try:
                _cursor, status_events = message_service.mark_read(
                    db, user_id, conversation_id, up_to_message_id
                )
            except HTTPException as exc:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "message_read_failed", "message": str(exc.detail)},
                )
                return

        await manager.push_status_events(status_events)
        return

    if event_type in ("typing.start", "typing.stop"):
        conversation_id = data.get("conversation_id")
        if not isinstance(conversation_id, int):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": f"{event_type} requires conversation_id"},
            )
            return

        with open_db_session(websocket.app) as db:
            try:
                conversation_service.require_active_member(db, conversation_id, user_id)
                member_ids = message_service.get_active_member_ids(db, conversation_id)
            except HTTPException:
                return

        other_members = [uid for uid in member_ids if uid != user_id]
        await manager.broadcast_to_users(
            other_members,
            "typing",
            {
                "conversation_id": conversation_id,
                "user_id": user_id,
                "is_typing": event_type == "typing.start",
            },
        )
        return

    if event_type == "message.reaction":
        message_id = data.get("message_id")
        emoji = data.get("emoji")
        if not isinstance(message_id, int) or not isinstance(emoji, str):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.reaction requires message_id and emoji"},
            )
            return

        with open_db_session(websocket.app) as db:
            try:
                conv_id, reactions, member_ids = message_service.toggle_reaction(
                    db, user_id, message_id, emoji
                )
            except HTTPException as exc:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "reaction_failed", "message": str(exc.detail)},
                )
                return

        await manager.broadcast_to_users(
            member_ids,
            "message.reaction",
            {
                "message_id": message_id,
                "conversation_id": conv_id,
                "reactions": reactions,
            },
        )
        return

    if event_type == "message.edit":
        message_id = data.get("message_id")
        body = data.get("body")
        if not isinstance(message_id, int) or not isinstance(body, str):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.edit requires message_id and body"},
            )
            return

        with open_db_session(websocket.app) as db:
            try:
                msg_out, member_ids = message_service.edit_message(db, user_id, message_id, body)
            except HTTPException as exc:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "message_edit_failed", "message": str(exc.detail)},
                )
                return

        await manager.broadcast_to_users(
            member_ids,
            "message.updated",
            {"message": msg_out.model_dump(mode="json")},
        )
        return

    if event_type == "message.delete":
        message_id = data.get("message_id")
        for_everyone = bool(data.get("for_everyone", False))
        if not isinstance(message_id, int):
            await manager.send_to_socket(
                websocket,
                "error",
                {"code": "invalid_payload", "message": "message.delete requires message_id"},
            )
            return

        with open_db_session(websocket.app) as db:
            try:
                conv_id, target_user_ids, deleted_for_all = message_service.delete_message(
                    db, user_id, message_id, for_everyone=for_everyone
                )
            except HTTPException as exc:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "message_delete_failed", "message": str(exc.detail)},
                )
                return

        await manager.broadcast_to_users(
            target_user_ids,
            "message.deleted",
            {
                "message_id": message_id,
                "conversation_id": conv_id,
                "for_everyone": deleted_for_all,
            },
        )
        return

    await manager.send_to_socket(
        websocket,
        "error",
        {"code": "unknown_event", "message": f"Unsupported event type: {event_type}"},
    )


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(default=None),
):
    """Main per-user WebSocket endpoint (/ws?token=<jwt>)."""
    # Verify JWT before accepting the socket so unauthorized clients never enter the pool
    user_id = decode_access_token(token) if token else None
    if user_id is None:
        await websocket.close(code=1008)
        return

    with open_db_session(websocket.app) as db:
        if db.get(User, user_id) is None:
            await websocket.close(code=1008)
            return

    is_first_socket = await manager.connect(user_id, websocket)

    try:
        # Mark pending messages delivered & broadcast online presence on connect
        with open_db_session(websocket.app) as db:
            if is_first_socket:
                presence = message_service.set_user_presence(db, user_id, True)
                peer_ids = message_service.get_presence_peer_ids(db, user_id)
            else:
                presence = None
                peer_ids = []
            delivered_events = message_service.mark_pending_delivered_on_connect(db, user_id)

        if presence is not None and peer_ids:
            await manager.broadcast_to_users(peer_ids, "presence.update", presence)
        await manager.push_status_events(delivered_events)

        while True:
            try:
                payload = await websocket.receive_json()
            except WebSocketDisconnect:
                raise
            except Exception:
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "invalid_json", "message": "Messages must be valid JSON objects"},
                )
                continue

            if not isinstance(payload, dict):
                await manager.send_to_socket(
                    websocket,
                    "error",
                    {"code": "invalid_payload", "message": "Payload must be a JSON object"},
                )
                continue

            await _handle_client_event(websocket, user_id, payload)

    except WebSocketDisconnect:
        pass
    finally:
        is_last_socket = manager.disconnect(user_id, websocket)
        if is_last_socket:
            with open_db_session(websocket.app) as db:
                presence = message_service.set_user_presence(db, user_id, False)
                peer_ids = message_service.get_presence_peer_ids(db, user_id)
            if peer_ids:
                await manager.broadcast_to_users(peer_ids, "presence.update", presence)
