# ArcChat (Signal Web Clone)

A full-stack real-time messaging web application modeled after **Signal**, built with **Next.js (App Router, TypeScript, Tailwind CSS, Zustand)** and **FastAPI (SQLAlchemy 2.0, SQLite, native WebSockets)**.

- **Live App:** https://signal-clone-theta-ten.vercel.app
- **Backend API:** https://signal-clone-8i0g.onrender.com/health

---

## Features

- **Mock OTP Authentication & Onboarding:** Login/register via phone number or username (`OTP: 123456`), profile setup (display name, about, avatar color/URL), JWT session persistence via `GET /me`, and route guards.
- **Contacts & Conversation List:** Search users, add/remove contacts, start 1:1 chats (`direct_key` idempotency), view conversations sorted by `last_activity_at`, live reordering, unread count badges, unread filter, and live presence (`Online` / `Last seen`).
- **Real-time 1:1 & Group Messaging:** Optimistic sending (`client_id` idempotency + `message.ack`), circle-check status ticks (`sending -> sent -> delivered -> read`), date dividers, consecutive message grouping, infinite scroll upward (`before_id`), smart auto-scroll, debounced typing indicators, and delta sync (`GET /sync`) on reconnect.
- **Group Management:** Create groups, rename groups, add/remove members, promote/demote admins, leave groups, system messages (`"X added Y"`), and live `conversation.updated` WebSocket broadcasts.
- **Signal Experience & Bonus Polish:** Light & Dark theme (persisted), Reply/Quote messages, Edit messages (`Edited`), Delete (`Delete for me` & `Delete for everyone`), Pin/Unpin messages, Emoji reactions, Image/File attachments (`POST /uploads`), Functional disappearing messages (`PATCH /conversations/{id}/disappearing`), Copy text, Message Info, Forward message, Settings page, "Coming Soon" modals, simulated E2EE lock/safety number modal, responsive mobile/tablet/desktop layout, and keyboard shortcuts (`Ctrl/Cmd+K`, `Esc`, `Alt+↑/↓`).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Zustand, Lucide Icons |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2.0, Pydantic v2, PyJWT |
| Database | SQLite (`PRAGMA foreign_keys=ON`) |
| Realtime | Native FastAPI WebSockets (`/ws?token=<jwt>`) |

---

## Architecture Overview

```
┌──────────────────────────────────┐       REST (Auth, History, Groups)       ┌─────────────────────────────┐
│   Next.js UI Components          │ ───────────────────────────────────────► │  FastAPI Routers (Thin)     │
│   (Sidebar, ChatPane, Modals)    │                                          │  /auth /contacts /sync ...  │
└────────────────┬─────────────────┘                                          └──────────────┬──────────────┘
                 │ reads / dispatches                                                        │ calls
                 ▼                                                                           ▼
┌──────────────────────────────────┐       WebSocket (/ws?token=<jwt>)        ┌─────────────────────────────┐
│   Zustand Stores                 │ ◄──────────────────────────────────────► │  Services Layer             │
│   authStore / chatStore / uiStore│   message.send, ack, new, status,        │  auth / contact /           │
└────────────────┬─────────────────┘   typing, presence, conversation.updated │  conversation / message /   │
                 │ uses                                                       │  group_service              │
                 ▼                                                            └──────────────┬──────────────┘
┌──────────────────────────────────┐                                                         │ ORM
│   lib/api.ts & lib/socket.ts     │                                          ┌──────────────▼──────────────┐
│   (Auto-reconnect + /sync)       │                                          │  SQLite + ConnectionManager │
└──────────────────────────────────┘                                          └─────────────────────────────┘
```

- **Strict REST vs. WebSocket split:** REST handles authentication, initial list loading, history pagination (`before_id`), contact/group mutations, and reconnect delta sync (`/sync`). WebSockets handle live message delivery, status receipts, typing relays, and presence updates.
- **Shared service layer:** Both REST routers and the `/ws` handler call the same `services/` functions so business rules (membership checks, idempotency, status calculation) live in one place.

---

## Database Schema (SQLite)

- `users(id, phone_number UNIQUE NULL, username UNIQUE NULL, display_name, about, avatar_url NULL, avatar_color, is_online, last_seen_at, created_at)`
- `contacts(id, owner_id FK, contact_user_id FK, nickname NULL, created_at)` — `UNIQUE(owner_id, contact_user_id)`
- `conversations(id, type 'direct'|'group', direct_key UNIQUE NULL, name NULL, avatar_url NULL, disappearing_seconds NULL, created_by FK, last_message_id FK NULL, pinned_message_id FK NULL, last_activity_at, created_at)`
- `conversation_members(id, conversation_id FK, user_id FK, role 'admin'|'member', last_read_message_id NULL, joined_at, left_at NULL)` — `UNIQUE(conversation_id, user_id)`
- `messages(id, conversation_id FK, sender_id FK NULL, client_id, type 'text'|'system', body, attachment_url NULL, attachment_name NULL, attachment_type NULL, reply_to_id NULL, expires_at NULL, edited_at NULL, is_deleted, created_at)` — `INDEX(conversation_id, id)`, `UNIQUE(sender_id, client_id)`
- `message_receipts(id, message_id FK, user_id FK, delivered_at NULL, read_at NULL)` — `UNIQUE(message_id, user_id)`
- `message_reactions(id, message_id FK, user_id FK, emoji, created_at)` — `UNIQUE(message_id, user_id)`
- `message_deletions(id, message_id FK, user_id FK, created_at)` — `UNIQUE(message_id, user_id)`

**Derived fields (not stored):**
- `unread_count`: count of non-system messages in the conversation with `id > last_read_message_id` and `sender_id != current_user_id`.
- Sender message `status`: `sent` -> `delivered` (all recipients have `delivered_at`) -> `read` (all recipients have `read_at`). Status only moves forward.

---

## API & WebSocket Overview

### REST Endpoints
- **Auth & Profile:** `POST /auth/request-otp`, `POST /auth/verify-otp`, `GET /me`, `PUT /me`
- **Users & Contacts:** `GET /users/search?q=`, `GET /contacts`, `POST /contacts`, `DELETE /contacts/{id}`
- **Conversations & History:** `GET /conversations`, `POST /conversations/direct`, `GET /conversations/{id}`, `GET /conversations/{id}/messages?before_id=&limit=`, `POST /conversations/{id}/read`, `GET /sync?after_message_id=`
- **Groups, Pinning & Disappearing Timer:** `POST /conversations/group`, `PATCH /conversations/{id}`, `PATCH /conversations/{id}/pin`, `PATCH /conversations/{id}/disappearing`, `POST /conversations/{id}/members`, `DELETE /conversations/{id}/members/{user_id}`, `PATCH /conversations/{id}/members/{user_id}`
- **Attachments:** `POST /uploads` (returns `/uploads/<file>` URL, name, and MIME type)

### WebSocket (`/ws?token=<jwt>`)
- **Client -> Server:** `message.send`, `message.delivered`, `message.read`, `message.reaction`, `message.edit`, `message.delete`, `typing.start`, `typing.stop`, `ping`
- **Server -> Client:** `message.ack`, `message.new`, `message.status`, `message.reaction`, `message.updated`, `message.deleted`, `typing`, `presence.update`, `conversation.updated`, `pong`, `error`

---

## Local Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --reload-dir app
```
- Swagger docs: `http://127.0.0.1:8000/docs`
- On first startup, `app/seed.py` populates 7 users, contacts, 4 direct chats, and 2 groups automatically if the database is empty.
- Run backend tests: `pytest -v` (from `backend/`).

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```
- Open `http://localhost:3000`.

---

## Demo Credentials

- **Demo User (Aryan Sharma):** Phone `+911234567890` (or username `aryan`), OTP `123456`
- **Second User for 2-Tab Realtime Testing (Priya Nair):** Phone `+919876543210` (or username `priya`), OTP `123456`
- Open a second **Incognito/Private** browser window to test live messaging, typing indicators, delivery/read ticks, and presence between two users.

---

## Deployment

### Backend (Docker / Render / Railway)
1. Build or deploy from `backend/Dockerfile` (`uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`).
2. Set `JWT_SECRET` (32+ random characters) and `FRONTEND_ORIGIN=https://your-frontend.vercel.app`.
3. Startup automatically creates SQLite tables and runs `seed_database` if empty.

### Frontend (Vercel / Netlify)
1. Deploy `frontend/` with root directory `frontend`.
2. Set `NEXT_PUBLIC_API_URL=https://your-backend-domain` and `NEXT_PUBLIC_WS_URL=wss://your-backend-domain/ws` (if `NEXT_PUBLIC_WS_URL` is omitted, `lib/socket.ts` derives `wss://` from `NEXT_PUBLIC_API_URL` automatically).

---

## Assumptions

- **Single backend instance:** `ConnectionManager` keeps active WebSocket connections in memory (`user_id -> set[WebSocket]`), assuming a single uvicorn worker/instance.
- **Mocked authentication & encryption:** OTP verification is fixed to `123456` in dev/demo mode, and end-to-end encryption UI/safety numbers are simulated with plain-text persistence in SQLite as specified.
