# Kerika + Clockify Integration — Development Guide

This guide is for developers working on the Clockify integration. It covers architecture, codebase structure, local development setup, and contribution guidelines for both approaches.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Approach 1: PWA Integration](#approach-1-pwa-integration)
  - [Directory Structure](#pwa-directory-structure)
  - [Redux Module](#redux-module)
  - [Components](#pwa-components)
  - [Local Development](#pwa-local-development)
  - [Wiring Into Existing Code](#wiring-into-existing-code)
  - [Testing](#pwa-testing)
- [Approach 2: Chrome Extension](#approach-2-chrome-extension)
  - [Directory Structure](#extension-directory-structure)
  - [Architecture](#extension-architecture)
  - [Local Development](#extension-local-development)
  - [Testing](#extension-testing)
  - [Publishing](#publishing-to-chrome-web-store)
- [Clockify API Reference](#clockify-api-reference)
- [Data Flow Diagrams](#data-flow-diagrams)
- [Common Patterns](#common-patterns)
- [Known Limitations](#known-limitations)
- [Future Enhancements](#future-enhancements)

---

## Architecture Overview

Both approaches share the same design principles:

1. **No backend changes** — all Clockify API calls happen from the client (browser)
2. **API key per user** — each user connects their own Clockify account
3. **Mappings stored locally** — board→project and card→task mappings are persisted in browser storage
4. **Time data lives in Clockify** — Kerika does not store any time tracking data

```
┌─────────────────────────────────────────────────┐
│                  User's Browser                  │
│                                                  │
│  ┌──────────────┐    ┌────────────────────────┐  │
│  │  Kerika PWA  │    │  Chrome Extension       │  │
│  │              │    │                          │  │
│  │  Redux       │    │  Content Script          │  │
│  │  Clockify    │    │  (detects context)       │  │
│  │  Module      │    │                          │  │
│  │     │        │    │  Service Worker          │  │
│  │     │        │    │  (API calls)             │  │
│  └─────┼────────┘    └──────────┼───────────────┘  │
│        │                        │                  │
│        └────────┬───────────────┘                  │
│                 │                                  │
└─────────────────┼──────────────────────────────────┘
                  │ HTTPS
                  ▼
         ┌────────────────┐
         │  Clockify API  │
         │  api.clockify  │
         │  .me/api/v1    │
         └────────────────┘
```

---

## Approach 1: PWA Integration

### Repository

- **Repo:** `git.kerika.net/kerikav4/pwa`
- **Branch:** `feature/clockify-integration`

### PWA Directory Structure

```
pwa/src/
├── redux/clockify/
│   ├── index.js           # Module registration (store + saga)
│   ├── actions.js         # Action constants & creators
│   ├── reducers.js        # State management
│   ├── selectors.js       # Memoized state selectors
│   ├── saga.js            # Side effects (API calls, timer loop)
│   └── clockify-api.js    # Clockify REST API wrapper
│
├── card-details/
│   └── card-clockify-timer.js   # Timer button component
│
└── components/account-preferences/
    └── account-preferences-clockify.js  # Settings component
```

### Redux Module

#### State Shape

```javascript
{
  clockify: {
    connection: {
      status: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR',
      user: { id, name, email } | null,
      workspace: { id, name } | null
    },
    activeTimer: {
      cardId: String | null,
      boardId: String | null,
      startTime: Number | null,    // Date.now() timestamp
      timeEntryId: String | null,  // Clockify time entry ID
      elapsed: Number              // seconds since start
    },
    timeEntries: {
      [cardId]: {
        loading: Boolean,
        entries: Array,   // Clockify time entry objects
        error: String | null
      }
    },
    mappings: {
      projects: { [boardId]: clockifyProjectId },
      tasks: { [cardId]: clockifyTaskId }
    }
  }
}
```

#### Actions

| Action | Dispatched When | Payload |
|--------|----------------|---------|
| `CLOCKIFY_API_KEY_SET` | User enters API key | `{ apiKey }` |
| `CLOCKIFY_API_KEY_REMOVED` | User disconnects | — |
| `CLOCKIFY_CONNECTION_STATUS` | Connection state changes | `{ status }` |
| `CLOCKIFY_USER_LOADED` | API key validated | `{ user }` |
| `CLOCKIFY_WORKSPACE_LOADED` | Workspace fetched | `{ workspace }` |
| `CLOCKIFY_TIMER_START_REQUESTED` | User clicks play | `{ cardId, boardId, cardTitle, boardName }` |
| `CLOCKIFY_TIMER_STARTED` | API call succeeds | `{ cardId, boardId, startTime, timeEntryId }` |
| `CLOCKIFY_TIMER_STOP_REQUESTED` | User clicks stop | — |
| `CLOCKIFY_TIMER_STOPPED` | API call succeeds | — |
| `CLOCKIFY_TIMER_TICK` | Every second while running | `{ elapsed }` |
| `CLOCKIFY_TIME_ENTRIES_LOAD_REQUESTED` | Card opened | `{ cardId, boardId }` |
| `CLOCKIFY_TIME_ENTRIES_LOADED` | Entries fetched | `{ cardId, entries }` |
| `CLOCKIFY_PROJECT_MAPPED` | Project created/found | `{ boardId, clockifyProjectId }` |
| `CLOCKIFY_TASK_MAPPED` | Task created/found | `{ cardId, clockifyTaskId }` |

#### Selectors

| Selector | Returns | Usage |
|----------|---------|-------|
| `connectionStatus(state)` | String | Show connection state in UI |
| `isConnected(state)` | Boolean | Guard timer actions |
| `clockifyUser(state)` | Object/null | Display user name |
| `workspace(state)` | Object/null | Display workspace |
| `activeTimer(state)` | Object | Full timer state |
| `isTimerRunning(state)` | Boolean | Disable start on other cards |
| `isTimerRunningForCard(state, cardId)` | Boolean | Show stop vs play icon |
| `timerElapsed(state)` | Number | Display elapsed time |
| `timeEntriesForCard(state, cardId)` | Object | Show entries list |
| `totalTimeForCard(state, cardId)` | Number (seconds) | Show total time |
| `projectIdForBoard(state, boardId)` | String/null | Lookup mapping |
| `taskIdForCard(state, cardId)` | String/null | Lookup mapping |

#### Saga Flow

```
INIT (on module load)
  └─> Check localStorage for API key
      └─> If found: validate → load workspace → restore mappings → CONNECTED

API_KEY_SET
  └─> Validate API key with Clockify
      ├─> Success: save to localStorage, load workspace, CONNECTED
      └─> Failure: CONNECTION_STATUS = ERROR

TIMER_START_REQUESTED
  └─> findOrCreateProject(boardName)
      └─> findOrCreateTask(cardTitle)
          └─> startTimeEntry()
              └─> TIMER_STARTED
                  └─> Fork timer tick loop (1s interval)

TIMER_STOP_REQUESTED
  └─> stopTimeEntry()
      └─> TIMER_STOPPED
          ├─> Cancel tick loop
          └─> Reload time entries for card
```

#### localStorage Keys

| Key | Content |
|-----|---------|
| `clockify_api_key` | User's Clockify API key (string) |
| `clockify_mappings` | JSON: `{ projects: {boardId: projectId}, tasks: {cardId: taskId} }` |

### PWA Components

#### `<card-clockify-timer>`

**File:** `pwa/src/card-details/card-clockify-timer.js`

Lit component that renders the timer button on the card detail view.

| Property | Type | Source |
|----------|------|--------|
| `readOnly` | Boolean | Parent component (done/trash columns) |
| `_isConnected` | Boolean | Redux: `clockify.selectors.isConnected` |
| `_isRunning` | Boolean | Redux: `clockify.selectors.isTimerRunning` |
| `_isRunningForThisCard` | Boolean | Redux: `clockify.selectors.isTimerRunningForCard` |
| `_elapsed` | Number | Redux: `clockify.selectors.timerElapsed` |
| `_totalTime` | Number | Redux: `clockify.selectors.totalTimeForCard` |
| `_cardId` | String | Redux: `router.selectors.cardId` |
| `_boardId` | String | Redux: `router.selectors.dialogBoardId` |

**States:**

| State | Icon | Display | Action |
|-------|------|---------|--------|
| Not connected | Hidden | — | — |
| Connected, idle | ▶ Play | Total time (if any) | Start timer |
| Timer running (this card) | ■ Stop (red) | `HH:MM:SS` ticking | Stop timer |
| Timer running (other card) | ▶ Play (disabled) | — | None |
| Read-only (done/trash) | ▶ Play (disabled) | Total time (if any) | None |

#### `<account-preferences-clockify>`

**File:** `pwa/src/components/account-preferences/account-preferences-clockify.js`

Settings component for the account preferences page.

**States:**
- **Disconnected:** API key input + Connect button + help link
- **Connecting:** Input disabled, button shows "Connecting..."
- **Connected:** Green dot, user name, workspace name, Disconnect button
- **Error:** Red dot, error message, retry

### PWA Local Development

```bash
cd pwa

# 1. Import environment config
gulp import-test2

# 2. Start dev server
npm run start

# 3. Set up proxy cookie for login (replace YOUR_IP)
# Visit: https://a.kerika-test2.dreamworld.solutions/dev-util.html?action=enable-proxy&proxy_url=http%3A%2F%2F{YOUR_IP}%3A8081

# 4. Open a board, open a card → you should see the timer button (after wiring)
```

### Wiring Into Existing Code

The Clockify module files are created but need to be wired into existing components. Here's what to do:

#### 1. Add Timer to Card Detail Dialog

**File:** `pwa/src/card-details/card-detail-desktop-dialog.js`

```javascript
// Add import at the top
import './card-clockify-timer.js';
```

In the `render()` method, add `<card-clockify-timer>` inside the `.status-due-date-tags-container` div (around line 696-707):

```javascript
<div class="status-due-date-tags-container">
  ${!this._trashed? html`
    <card-status-select ...></card-status-select>
  `: html`
    ${this.__restoreButtonTemplate}
  `}
  ${!this._done && !this._trashed ? html`
    <card-due-date-select ...></card-due-date-select>
  ` : ''}
  ${this._tagsEnabled ? html `
    <card-tags-select ...></card-tags-select>
  `: ''}

  <!-- ADD THIS -->
  <card-clockify-timer
    ?readOnly=${!this._writePermission || this._done || this._trashed}>
  </card-clockify-timer>
</div>
```

#### 2. Add Settings to Account Preferences

**File:** `pwa/src/components/account-preferences/account-preferences-page.js`

```javascript
// Add import at the top
import './account-preferences-clockify.js';
```

Add the component in the preferences layout (inside the scrollable container):

```javascript
<account-preferences-clockify></account-preferences-clockify>
```

#### 3. Load Time Entries on Card Open

**File:** `pwa/src/redux/card-details/saga.js`

In the `load()` generator, after card data is loaded, dispatch a time entries load:

```javascript
import * as clockify from '../clockify/index.js';

// Inside load() after card data loads:
const isClockifyConnected = yield select(clockify.selectors.isConnected);
if (isClockifyConnected) {
  yield put(clockify.actions.loadTimeEntries(cardId, boardId));
}
```

### PWA Testing

```bash
# Manual testing checklist:

# 1. Preferences page
# - [ ] Enter invalid API key → shows error
# - [ ] Enter valid API key → shows connected + user name
# - [ ] Click Disconnect → clears state
# - [ ] Refresh page → auto-reconnects with saved key

# 2. Timer on card
# - [ ] Connected → timer button visible
# - [ ] Disconnected → timer button hidden
# - [ ] Click play → timer starts, button turns red
# - [ ] Click stop → timer stops, time saved
# - [ ] Open another card → play disabled while timer runs elsewhere
# - [ ] Card in Done column → timer disabled (readOnly)
# - [ ] Card in Trash column → timer disabled (readOnly)

# 3. Clockify side
# - [ ] Project created with board name
# - [ ] Task created with card title
# - [ ] Time entry visible in Clockify dashboard
# - [ ] Start/end times are correct
```

---

## Approach 2: Chrome Extension

### Repository

- **Repo:** [github.com/shakil-mansuri-dream/kerika-clockify-extension](https://github.com/shakil-mansuri-dream/kerika-clockify-extension)
- **Branch:** `main`

### Extension Directory Structure

```
kerika-clockify-extension/
├── manifest.json                # Manifest V3 configuration
├── background/
│   └── service-worker.js        # API calls, timer state, message handler
├── content-scripts/
│   ├── kerika-detector.js       # Detects board/card context from DOM/URL
│   └── timer-injector.js        # Injects timer UI into card detail view
├── popup/
│   ├── popup.html               # Extension popup layout
│   └── popup.js                 # Popup logic
├── options/
│   ├── options.html             # Settings page layout
│   └── options.js               # Settings logic
├── styles/
│   └── injected.css             # Styles for injected timer UI
└── icons/
    ├── icon.svg                 # Source icon (convert to PNG)
    └── README.md                # Icon conversion instructions
```

### Extension Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Chrome Extension                       │
│                                                           │
│  ┌─────────────────┐  messages  ┌──────────────────────┐ │
│  │  Content Scripts │◄─────────►│  Service Worker       │ │
│  │                  │           │  (background)         │ │
│  │  kerika-detector │           │                       │ │
│  │  - URL parsing   │           │  - Clockify API calls │ │
│  │  - DOM reading   │           │  - Timer state        │ │
│  │  - MutationObs.  │           │  - chrome.storage     │ │
│  │                  │           │  - chrome.alarms      │ │
│  │  timer-injector  │           │                       │ │
│  │  - Inject button │           └──────────┬────────────┘ │
│  │  - Update UI     │                      │              │
│  │  - Handle clicks │           ┌──────────┴────────────┐ │
│  └─────────────────┘           │  Popup / Options       │ │
│                                 │  - Settings UI         │ │
│                                 │  - Timer controls      │ │
│                                 └───────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

#### Component Responsibilities

| Component | File | Role |
|-----------|------|------|
| **Service Worker** | `background/service-worker.js` | All Clockify API calls, timer state management, message routing |
| **Kerika Detector** | `content-scripts/kerika-detector.js` | Reads URL + DOM to determine current board/card context |
| **Timer Injector** | `content-scripts/timer-injector.js` | Injects timer button into card detail view, handles UI updates |
| **Popup** | `popup/popup.{html,js}` | Quick access to timer status and controls |
| **Options** | `options/options.{html,js}` | API key setup and preferences |

#### Message Protocol

All communication between components uses `chrome.runtime.sendMessage`:

| Message Type | From | To | Payload | Response |
|-------------|------|-----|---------|----------|
| `VALIDATE_API_KEY` | Options | SW | `{ apiKey }` | `{ success, user, workspace }` |
| `GET_CONNECTION` | Popup/CS | SW | — | `{ connected, user, workspace }` |
| `DISCONNECT` | Options | SW | — | `{ success }` |
| `START_TIMER` | CS/Popup | SW | `{ cardId, cardTitle, boardId, boardName }` | `{ success, timerState }` |
| `STOP_TIMER` | CS/Popup | SW | — | `{ success, stoppedCardId }` |
| `GET_STATUS` | CS/Popup | SW | — | `{ running, cardId, elapsed, ... }` |
| `GET_TIME_ENTRIES` | CS | SW | `{ cardId, boardId }` | `{ entries }` |

*SW = Service Worker, CS = Content Script*

#### Storage

| Storage Type | Key | Content | Synced? |
|-------------|-----|---------|---------|
| `chrome.storage.sync` | `apiKey` | Clockify API key | Yes |
| `chrome.storage.sync` | `userId`, `userName`, `userEmail` | User info | Yes |
| `chrome.storage.sync` | `workspaceId`, `workspaceName` | Workspace info | Yes |
| `chrome.storage.sync` | `autoCreateProjects` | Preference | Yes |
| `chrome.storage.sync` | `autoCreateTasks` | Preference | Yes |
| `chrome.storage.local` | `boardMappings` | `{ boardId: projectId }` | No |
| `chrome.storage.local` | `cardMappings` | `{ cardId: taskId }` | No |

### Extension Local Development

```bash
# 1. Clone the repo
git clone https://github.com/shakil-mansuri-dream/kerika-clockify-extension.git
cd kerika-clockify-extension

# 2. Load in Chrome
# - Open chrome://extensions/
# - Enable "Developer mode"
# - Click "Load unpacked"
# - Select this directory

# 3. Make changes to any file

# 4. Reload the extension
# - Go to chrome://extensions/
# - Click the refresh icon on the extension card
# - OR press Ctrl+R on the extensions page

# 5. For content script changes:
# - Reload the extension (step 4)
# - Refresh the Kerika tab

# 6. For service worker changes:
# - Reload the extension (step 4)
# - Click "Inspect views: service worker" to see console logs

# 7. For popup/options changes:
# - Just close and reopen the popup/options page
```

#### Debugging

```bash
# Service Worker logs:
# chrome://extensions/ → extension card → "Inspect views: service worker"

# Content Script logs:
# Open DevTools on the Kerika tab → Console
# Filter by "clockify" or "kerika-clockify"

# Popup logs:
# Right-click extension icon → "Inspect popup"

# Storage inspection:
# In service worker DevTools console:
chrome.storage.sync.get(null, console.log)
chrome.storage.local.get(null, console.log)
```

#### DOM Injection Points

The timer injector looks for these elements in order:

1. **Primary:** `card-detail-desktop-dialog` → shadowRoot → `.status-due-date-tags-container`
2. **Secondary:** `card-detail-desktop-dialog` → shadowRoot → `.action-btn-row`
3. **Fallback:** `card-detail-desktop-dialog` → shadowRoot → `header`

> **Shadow DOM Note:** Kerika uses Lit/Web Components with Shadow DOM. The content script may need to traverse `shadowRoot` to find injection points. If Kerika's shadow DOM mode changes, injection logic may need updating.

#### Context Detection Logic

```
kerika-detector.js reads context from:

1. URL Parsing:
   pathname.split('/') → segments
   segments[1] === 'board' → segments[2] = boardId
   segments[3].startsWith('crd_') → cardId

2. DOM Properties:
   document.querySelector('kerika-board-page').boardId
   document.querySelector('kerika-board-card-details').cardId

3. DOM Text Content:
   Board name from toolbar element text
   Card title from card detail header text

4. Visibility Check:
   card-detail-desktop-dialog.offsetParent !== null → isCardDetailOpen
```

### Extension Testing

```bash
# Manual testing checklist:

# 1. Options page
# - [ ] Enter invalid API key → shows error message
# - [ ] Enter valid API key → shows "Connected" with user info
# - [ ] Toggle preferences → saved to chrome.storage.sync
# - [ ] Click Disconnect → clears all stored data
# - [ ] Reopen options → still connected (persisted via sync storage)

# 2. Content script (on Kerika page)
# - [ ] Navigate to board → context detected (check console)
# - [ ] Open card → timer button injected
# - [ ] Close card → timer button removed
# - [ ] Navigate to different card → timer re-injected for new card
# - [ ] Click play → timer starts, button turns red
# - [ ] Click stop → timer stops, total time shown

# 3. Popup
# - [ ] Not connected → shows "Open Settings" button
# - [ ] Connected, no card → shows "Navigate to a card"
# - [ ] Connected, on card → shows card name + Start button
# - [ ] Timer running → shows elapsed time + Stop button
# - [ ] Settings link → opens options page

# 4. Badge
# - [ ] Timer running → red badge with elapsed time
# - [ ] Timer stopped → badge cleared

# 5. Cross-page
# - [ ] Start timer on card A, navigate to card B → B shows disabled play
# - [ ] Stop timer on card A from popup → card B play re-enabled
# - [ ] Refresh Kerika page → timer state preserved
```

### Publishing to Chrome Web Store

1. **Generate PNG icons** from `icons/icon.svg`:
   ```bash
   # Using Inkscape
   inkscape -w 16 -h 16 icons/icon.svg -o icons/icon16.png
   inkscape -w 48 -h 48 icons/icon.svg -o icons/icon48.png
   inkscape -w 128 -h 128 icons/icon.svg -o icons/icon128.png
   ```

2. **Create a ZIP** of the extension:
   ```bash
   zip -r kerika-clockify-extension.zip . \
     -x ".git/*" "icons/icon.svg" "icons/README.md" "*.md"
   ```

3. **Upload to Chrome Web Store:**
   - Go to [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   - Pay one-time $5 registration fee (if not already registered)
   - Click "New Item" → upload the ZIP
   - Fill in listing details (description, screenshots, category)
   - Submit for review (typically 1-3 business days)

4. **Store Listing Info:**
   - **Category:** Productivity
   - **Language:** English
   - **Screenshots:** Capture timer on card detail, popup, options page

---

## Clockify API Reference

Base URL: `https://api.clockify.me/api/v1`

Authentication: `X-Api-Key: {apiKey}` header on all requests.

### Endpoints Used

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/user` | GET | Validate API key, get user info |
| `/workspaces` | GET | List user's workspaces |
| `/workspaces/{wId}/projects` | GET | List projects (filter by `?name=`) |
| `/workspaces/{wId}/projects` | POST | Create project `{ name, isPublic }` |
| `/workspaces/{wId}/projects/{pId}/tasks` | GET | List tasks (filter by `?name=`) |
| `/workspaces/{wId}/projects/{pId}/tasks` | POST | Create task `{ name }` |
| `/workspaces/{wId}/time-entries` | POST | Start time entry `{ start, projectId, taskId, description }` |
| `/workspaces/{wId}/user/{uId}/time-entries` | PATCH | Stop time entry `{ end }` |
| `/workspaces/{wId}/user/{uId}/time-entries` | GET | List time entries (filter by `?project=&task=`) |

### Rate Limits

- **50 requests/second** per workspace (when using addon token)
- Standard API keys have lower limits — be conservative
- Implement retry with backoff for 429 responses

### Response Format

All responses are JSON. Time entries have this structure:

```json
{
  "id": "entry_id",
  "description": "Card title",
  "timeInterval": {
    "start": "2026-03-20T10:00:00Z",
    "end": "2026-03-20T10:30:00Z",
    "duration": "PT30M"
  },
  "projectId": "project_id",
  "taskId": "task_id",
  "userId": "user_id"
}
```

### API Documentation

- [Full API Docs](https://docs.clockify.me/)
- [API Overview](https://clockify.me/help/getting-started/clockify-api-overview)

---

## Data Flow Diagrams

### Start Timer Flow

```
User clicks Play on Card
        │
        ▼
[Check connection] ──── Not connected ──► Show message
        │
    Connected
        │
        ▼
[Find Clockify project for board]
        │
  ┌─────┴─────┐
  │ Found     │ Not found
  │           │
  │           ▼
  │    [Create project]
  │           │
  └─────┬─────┘
        │
        ▼
[Find Clockify task for card]
        │
  ┌─────┴─────┐
  │ Found     │ Not found
  │           │
  │           ▼
  │    [Create task]
  │           │
  └─────┬─────┘
        │
        ▼
[POST /time-entries] ──► Clockify starts timer
        │
        ▼
[Save mappings to storage]
        │
        ▼
[Update UI: show stop button + ticking time]
```

### Stop Timer Flow

```
User clicks Stop
        │
        ▼
[PATCH /user/{id}/time-entries] ──► Clockify stops timer
        │
        ▼
[Clear timer state]
        │
        ▼
[GET /user/{id}/time-entries] ──► Fetch updated entries
        │
        ▼
[Update UI: show play button + total time]
```

---

## Common Patterns

### Error Handling

Both approaches handle these error cases:

| Error | Handling |
|-------|----------|
| Invalid API key (401) | Show error, prompt re-entry |
| Network failure | Log to console, retry on next action |
| Rate limited (429) | Not yet handled — should add retry with backoff |
| Project/task creation fails | Log error, show toast/alert |
| Timer stop fails | Log error, timer state may be inconsistent |

### Mapping Strategy

The `findOrCreate` pattern is used for both projects and tasks:

1. **Search** for existing project/task by exact name match
2. **Create** if not found
3. **Save** mapping (`boardId→projectId`, `cardId→taskId`) to local storage
4. On subsequent uses, mapping is already cached — skip the search

> **Edge case:** If a board/card is renamed, the mapping still points to the old project/task. The Clockify project/task name won't auto-update.

### Timer State Consistency

- Only one timer can run at a time (Clockify enforces this per-user)
- If the browser/extension crashes while a timer is running, the timer continues in Clockify
- User must manually stop orphaned timers via [Clockify app](https://app.clockify.me)

---

## Known Limitations

| Limitation | Reason | Workaround |
|-----------|--------|------------|
| No cross-device timer sync | Timer state is in-memory (PWA) or service worker (ext) | Use Clockify app to see/stop timers from other devices |
| Board/card rename doesn't update Clockify | Mapping is by ID, not name | Manually rename in Clockify |
| No time editing from Kerika | Would need backend API | Use Clockify app |
| Extension depends on DOM structure | Shadow DOM traversal is fragile | Update injection selectors if Kerika UI changes |
| localStorage cleared = lost mappings | Browser data is ephemeral | Mappings are recreated on next use; time entries are safe |
| One workspace only | First workspace is auto-selected | Add workspace selector in preferences |
| No offline support | Clockify API requires internet | Queue actions for later — not yet implemented |

---

## Future Enhancements

### Short Term
- [ ] Auto-start timer when card status changes to `IN_PROGRESS`
- [ ] Auto-stop timer when card status changes to `NEEDS_REVIEW` or `DONE`
- [ ] Add workspace selector for users with multiple workspaces
- [ ] Retry with exponential backoff for rate-limited API calls
- [ ] Show time entries list (not just total) on card detail

### Medium Term
- [ ] Board-level time summary (total time across all cards)
- [ ] Timer notification (browser notification when timer exceeds a threshold)
- [ ] Bulk time export for a board
- [ ] Firefox/Edge extension port
- [ ] Manual time entry form (log time without real-time tracking)

### Long Term
- [ ] Backend integration (when server team has capacity)
- [ ] Time estimates on cards (compare estimated vs actual)
- [ ] Team time reports within Kerika
- [ ] Billable/non-billable time classification
- [ ] Integration with Clockify invoicing
