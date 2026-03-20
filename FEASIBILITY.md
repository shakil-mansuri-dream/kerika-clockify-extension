# Kerika + Clockify Integration: Feasibility Analysis

**Verdict: Yes, integration is possible.** Both systems have the building blocks needed.
**Constraint:** No backend changes — server team is busy.

## What Kerika Already Has

- **REST APIs** for cards, tasks, boards (OpenAPI specs in `server/*/openapi.yaml`)
- **Kafka event streaming** — `CardCreated`, `CardMoved`, `CardUpdated`, `TaskCreated`, etc.
- **Existing integration patterns** — Trello import, Mailgun webhooks, Google/Microsoft/Box OAuth
- **No time tracking features currently** — the card/task models have no time-related fields

## What Clockify Offers

- **REST API** with API key auth (`X-Api-Key` header)
- **Webhooks** for real-time events (timer start/stop, time entry CRUD)
- **Projects/Tasks** structure that maps naturally to Kerika boards/cards
- Rate limit: 50 req/sec per workspace
- CORS supported for browser-based requests
- [Clockify API Documentation](https://docs.clockify.me/)

---

## Approach 1: Core Codebase (Built into PWA)

Integration lives inside the Kerika PWA — no backend changes, all Clockify API calls happen directly from the browser.

### How It Works

1. **User connects Clockify** — enters their Clockify API key in Kerika preferences/settings
2. **API key stored locally** — in browser storage (localStorage/IndexedDB), no server involvement
3. **Clockify API called from PWA** — all requests go directly from browser to Clockify's API
4. **Time data displayed on cards** — fetched on-demand from Clockify when viewing card details

### Features

| Feature | Description | Complexity |
|---------|-------------|------------|
| **Connect Clockify account** | Settings page to enter/validate API key | Low |
| **Start/Stop timer** | Button on card detail view to toggle Clockify timer | Low |
| **Log time manually** | Form to add time entry for a card | Low |
| **View time entries** | Show logged time on card detail view | Medium |
| **Auto-create Clockify project** | Create Clockify project when user opens a board | Low |
| **Auto-create Clockify task** | Create Clockify task when user opens a card | Low |
| **Time summary per board** | Aggregate time across all cards in a board | Medium |

### What Would Need to Be Built in PWA

1. **Clockify settings component** — API key input + validation in user preferences
2. **Timer button component** — start/stop timer on card detail view
3. **Time entries display component** — list of time entries on a card
4. **Clockify API service** — wrapper around Clockify REST API calls
5. **Redux module** (`pwa/src/redux/clockify/`) — state management for Clockify data
6. **Mapping utility** — maps Kerika board/card IDs to Clockify project/task IDs (stored in localStorage)

### Pros

- Seamless UX — feels native to Kerika
- Accessible to all Kerika users without installing anything extra
- Full control over UI/UX and integration depth
- Can leverage existing Redux/Lit architecture

### Cons

- Requires PWA development effort and release cycle
- Time data lives only in Clockify — not searchable within Kerika
- Each user must connect their own Clockify account individually
- If user clears browser storage, project/task mappings are lost
- Only works in the active browser session (no cross-device auto-sync)

---

## Approach 2: Chrome Extension

Standalone Chrome extension that detects when user is on Kerika and injects Clockify timer controls.

### How It Works

1. **User installs Chrome extension** from Chrome Web Store
2. **Extension detects Kerika pages** — uses content scripts on `*.kerika.com` / `*.kerika.net`
3. **Injects timer UI** — adds start/stop button and time display into card detail views
4. **Calls Clockify API** — from extension's background script (no CORS issues)
5. **Stores mappings** — board/card → Clockify project/task in `chrome.storage.sync` (synced across devices)

### Features

| Feature | Description | Complexity |
|---------|-------------|------------|
| **Connect Clockify account** | Extension popup to enter/validate API key | Low |
| **Start/Stop timer** | Injected button on card detail view | Medium |
| **Log time manually** | Injected form on card detail view | Medium |
| **View time entries** | Injected time list on card detail view | Medium |
| **Auto-create Clockify project** | Create Clockify project from board context | Low |
| **Auto-create Clockify task** | Create Clockify task from card context | Low |
| **Popup timer** | Quick timer control in extension popup | Low |
| **Badge indicator** | Show running timer status on extension icon | Low |

### Extension Architecture

```
Chrome Extension
├── manifest.json          (Manifest V3)
├── popup/                 (Extension popup UI)
│   ├── popup.html
│   └── popup.js
├── content-scripts/       (Injected into Kerika pages)
│   ├── kerika-detector.js (Detects board/card context)
│   └── timer-injector.js  (Injects timer UI into card detail)
├── background/
│   └── service-worker.js  (Clockify API calls, badge updates)
├── options/               (Settings page)
│   ├── options.html
│   └── options.js
└── styles/
    └── injected.css       (Styles for injected UI)
```

### How the Extension Detects Kerika Context

```
URL pattern: https://a.kerika.com/app/...
                                    │
Content script reads DOM ───────► Extracts:
                                    - Board ID / Board name
                                    - Card ID / Card title
                                    - Card status
                                    - Current user
                                    │
                                    ▼
                          Maps to Clockify project/task
```

### What Would Need to Be Built

1. **Content script** — detects Kerika page context (board/card), injects timer UI
2. **Background service worker** — handles Clockify API calls, manages timer state
3. **Popup UI** — quick timer control, current status, settings link
4. **Options page** — Clockify API key input, workspace selection, preferences
5. **Clockify API service** — wrapper around Clockify REST API calls
6. **DOM parser** — extracts board/card info from Kerika's DOM structure
7. **Storage layer** — `chrome.storage.sync` for mappings and settings

### Pros

- **Zero changes to Kerika codebase** — completely independent
- **No CORS issues** — extension background scripts bypass CORS
- **Cross-device sync** — `chrome.storage.sync` syncs settings across Chrome instances
- **Independent release cycle** — can ship updates without Kerika release
- **Can be offered to users immediately** — no waiting for Kerika deployment
- **Badge indicator** — always-visible timer status

### Cons

- Chrome only (no Firefox/Safari without porting)
- Depends on Kerika's DOM structure — fragile if UI changes significantly
- Users must install a separate extension
- Limited to what can be scraped from the DOM (no access to Redux store directly)
- Chrome Web Store review process for publishing

---

## Comparison

| Aspect | Core Codebase (PWA) | Chrome Extension |
|--------|-------------------|-----------------|
| **Development effort** | Medium | Medium |
| **Backend changes** | None | None |
| **Kerika release needed** | Yes | No |
| **User installation** | Nothing extra | Install extension |
| **Browser support** | All browsers | Chrome only |
| **UX quality** | Native, seamless | Injected, may feel separate |
| **Maintenance** | Tied to PWA codebase | Independent, but DOM-dependent |
| **Cross-device sync** | No (localStorage) | Yes (chrome.storage.sync) |
| **Time to ship** | Depends on PWA release cycle | Independent |
| **CORS** | Supported by Clockify | Not an issue (background script) |

---

## Common: Clockify API Calls Needed

| Action | Clockify API Endpoint | Method |
|--------|----------------------|--------|
| Validate API key | `/api/v1/user` | GET |
| Get workspace | `/api/v1/workspaces` | GET |
| Create project | `/api/v1/workspaces/{wId}/projects` | POST |
| Find project | `/api/v1/workspaces/{wId}/projects?name={boardName}` | GET |
| Create task | `/api/v1/workspaces/{wId}/projects/{pId}/tasks` | POST |
| Start timer | `/api/v1/workspaces/{wId}/time-entries` | POST |
| Stop timer | `/api/v1/workspaces/{wId}/user/{uId}/time-entries` | PATCH |
| Get time entries | `/api/v1/workspaces/{wId}/user/{uId}/time-entries?project={pId}` | GET |

## Common: Key Data Mapping

| Kerika | Clockify |
|--------|----------|
| Board (`boardId`) + board name | Project (name = board name) |
| Card (`crd_*`) + card title | Task (name = card title + refNo) |
| Card assignments (user IDs) | Team members |
| Card `IN_PROGRESS` status | Timer start (optional) |
| Card `NEEDS_REVIEW` status | Timer stop (optional) |

---

## Data Flow

```
User clicks "Start Timer" on Card
        │
        ▼
PWA / Extension calls Clockify API ──────► Clockify
  (using user's API key)                      │
        │                                     │
        ▼                                     ▼
UI shows running timer                  Timer starts in Clockify
        │
        ▼
User clicks "Stop Timer"
        │
        ▼
PWA / Extension calls Clockify API ──────► Clockify
        │                                     │
        ▼                                     ▼
UI shows logged time                    Time entry saved
```

## References

- [Clockify API Documentation](https://docs.clockify.me/)
- [Clockify API Overview](https://clockify.me/help/getting-started/clockify-api-overview)
- [Clockify Integrations](https://clockify.me/integrations)
- [Chrome Extensions Manifest V3](https://developer.chrome.com/docs/extensions/mv3/)
