# Gully Cricket Live

A real-time cricket scorer and live match center built for local and tape-ball matches. The scorer taps deliveries on a phone or desktop browser, SQLite keeps the book offline if connectivity drops, and anyone with the follow link watches an ESPNcricinfo-inspired live scoreboard update over WebSockets—no accounts required.

![Gully Cricket Live — ESPNcricinfo-inspired responsive follow page and Expo scorer app with 4-mode theme switcher](docs/demo-v2.gif)

---

## Architecture Overview

```mermaid
flowchart LR
  scorer["Scorer App (Expo Mobile + Web)\nPure TS Engine · SQLite Outbox · 4-Mode Theme"]
  api["FastAPI Backend\nPure Python Engine · Bounded WS Hub"]
  db[("Postgres 16\nAppend-Only Ball Log + Match Snapshots")]
  follow["Public Follow Page (/follow/{slug})\nResponsive Desktop & Mobile · WebSocket"]

  scorer -->|"create, innings, events, undo"| api
  api -->|"write log + snapshot"| db
  db -->|"O(1) snapshot read"| api
  api -->|"snapshot, ball, undo"| follow
```

- **Shared Rules Contract (`contracts/`)**: One scoring specification (`contracts/RULES.md`), OpenAPI contract (`contracts/openapi.yaml`), JSON Schemas (`contracts/schemas/`), and golden valid/invalid fixtures (`contracts/fixtures/`) verified identically by both the Python (`api/app/engine.py`) and TypeScript (`mobile/src/engine/engine.ts`) engines.
- **Append-Only Ball Log**: Every delivery is stored with a client-generated `client_uuid` and monotonic `seq`. Undo voids the latest non-voided ball without deleting rows or reusing `seq` values. All totals, run rates, partnerships, and match results are deterministically replayed from non-voided rows.

---

## Key Engineering Decisions

### 1. Offline-First Sync & Idempotency
- **Serialized Outbox Mutex (`mobile/src/sync/kick.ts`)**: Rapid scoring taps, undos, and app-foreground events can trigger `kickFlush` concurrently. A module-level in-flight promise guard (`activeFlush`) with a coalesced trailing run (`queuedForce`) ensures at most one flush loop executes at a time, preventing duplicate `POST /matches` creations or double `POST /events/undo` voids.
- **Idempotent Retried Undo Recovery (`api/app/routes/matches.py` & `mobile/src/sync/flush.ts`)**: If an undo succeeds on the server but the response drops before reaching the phone, the retry receives `409 nothing_to_undo`. The API emits an `X-Voided-Client-Uuids` header on `GET /matches/{id}` (preserving strict `match-state.schema.json` compliance in the JSON body), allowing the mobile outbox to confirm the ball is already voided and advance the queue cleanly.
- **SQLite Summary Cache (`mobile/src/db/database.ts`)**: Rather than replaying every ball of every match on the home screen (N+1 replays), `summary_title` and `summary_score` are cached on the `matches` table during every write transaction, with automatic backfill for legacy local rows.

### 2. Real-Time Broadcast & Read Performance
- **Snapshot-Backed Public Reads (`api/app/persist.py` & `api/app/routes/public.py`)**: Mutations write both the append-only ball log and `match_snapshots.state_json` inside the same database transaction. Public endpoints (`/m/{slug}`, `/m/{slug}/scorecard`, `/follow/{slug}`, and initial WebSocket snapshots) read `match_snapshots` directly in a single `JOIN` query instead of querying 5 tables and replaying the full ball log on every spectator hit.
- **Innings-Start Live Broadcast (`api/app/routes/matches.py`)**: `POST /matches/{id}/innings` publishes a `snapshot` frame to `BroadcastHub` immediately after commit so spectators waiting during an innings break see the chase open before the first ball is bowled.
- **Bounded WebSocket Queues (`api/app/broadcast.py`)**: `InMemoryHub` caps per-subscriber queues (`maxsize=32`). If a spectator connection stalls, the oldest queued frame is evicted in favor of the latest full-state snapshot so memory stays bounded. *(Note: `InMemoryHub` is single-process; keep `uvicorn --workers 1` until swapping `BroadcastHub` for Redis/Postgres `LISTEN/NOTIFY`.)*

### 3. ESPNcricinfo-Inspired Responsive Redesign (Mobile & Desktop)
- **Public Follow Page (`api/app/templates/follow.html` & `follow_view.js`)**:
  - **Desktop (`>= 960px`)**: Two-column match-center dashboard with a top team-scorecard banner, horizontal section tabs (*All / Live / Scorecard / Overs*), collapsible innings cards with tabular batting/bowling/partnership grids on the left, and a sticky right rail showing *At the crease* and *Recent overs*.
  - **Mobile**: Compact stacked score banner, horizontally scrollable filter tabs, collapsible `<details>` innings accordions, and color-coded ball-by-ball pips (`4` blue, `6` green, `W` red, extras amber, dots muted).
- **Expo Scorer App (`mobile/`)**:
  - Uses `useWindowDimensions()` (`useResponsive`) so running on desktop web (`npx expo start --web`) renders a centered multi-column dashboard (live scoreboard alongside keypad on the scoring screen; batting/bowling beside FOW/partnerships/overs on the scorecard; two-column match cards on home), while phones stay thumb-friendly and single-column.

### 4. Four-Mode Theme System (Device, Light, Dark, Sunset–Sunrise)
Both the public follow page and the Expo app support four user-selectable themes persisted locally (`localStorage` on web, SQLite `settings` table on mobile):
1. **Device**: Follows the OS preference (`prefers-color-scheme` / `useColorScheme`).
2. **Light**: High-contrast ESPNcricinfo-inspired daylight palette.
3. **Dark**: Low-glare broadcast night palette.
4. **Sunset–Sunrise**: Automatically switches to **Dark** from local sunset to sunrise and **Light** from sunrise to sunset. Sunrise and sunset minutes are calculated locally with zero external API calls using a NOAA solar-elevation approximation (using browser geolocation when granted on web, falling back cleanly to timezone-derived longitude), re-evaluated every 60 seconds and on app foreground.

### 5. Security & Production Hardening
- **Scorer Auth**: 256-bit random bearer tokens hashed with SHA-256 and verified in constant time via `hmac.compare_digest`. Plaintext tokens are returned once on `POST /matches` and never logged. `GET /matches/{id}/scorecard` preserves the OpenAPI contract (public when `Authorization` is omitted; validated when present).
- **Bounded Inputs (`api/app/schemas.py`)**: Strict Pydantic models (`extra="forbid"`) enforce upper bounds on team/player names, squad sizes, overs, extras, and event batch lengths.
- **Configurable CORS (`api/app/main.py`)**: `CORS_ORIGINS` environment variable supports comma-separated production origins (defaulting to `*` for local development) and exposes `X-Voided-Client-Uuids`.
- **Container Hardening (`api/Dockerfile` & `docker-compose.yml`)**: Runs `uvicorn` as non-root `appuser` (UID `10001`) and mounts a named `pgdata` volume so Postgres data persists across container restarts.

---

## Run Locally

### Prerequisites
- Docker & Docker Compose
- Node.js 22+
- Python 3.12+ with [uv](https://docs.astral.sh/uv/)

### 1. Start the API & Postgres
```bash
docker compose up --build
curl http://127.0.0.1:8000/healthz
# -> {"ok":true}
```

### 2. Start the Scorer App (Mobile & Desktop Web)
```bash
cd mobile
npm ci
```

**PowerShell:**
```powershell
$env:EXPO_PUBLIC_API_URL = "http://127.0.0.1:8000"
npx expo start          # Phone (Expo Go) or press 'w' for Desktop Web
```

**Bash / Zsh:**
```bash
EXPO_PUBLIC_API_URL=http://127.0.0.1:8000 npx expo start
```

> **Note:** A physical phone on the same Wi-Fi cannot reach `127.0.0.1`. Set `EXPO_PUBLIC_API_URL` to your machine's LAN IP (e.g., `http://192.168.1.10:8000`). Once synced, open `{API_URL}/follow/{slug}` in any desktop or mobile browser.

---

## Verification & Tests

### API (requires Docker for Postgres 16 test container)
```bash
cd api
uv sync --frozen --all-groups
uv run ruff check .
uv run mypy
uv run pytest
```

### Mobile & Web
```bash
cd mobile
npm ci
npx eslint .
npx tsc --noEmit
npx jest --watchman=false
```

CI (`.github/workflows/ci.yml`) runs all checks above plus the Docker image build on every push and pull request.
