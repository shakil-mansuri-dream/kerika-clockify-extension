# Kerika + Clockify Integration — User Guide

This guide covers two ways to track time on Kerika cards using Clockify:

1. **Built-in PWA Integration** — native timer inside Kerika
2. **Chrome Extension** — standalone browser extension

Both approaches work independently. Choose one or use both.

---

## Prerequisites

### 1. Create a Clockify Account

If you don't have one already:

1. Go to [https://clockify.me](https://clockify.me)
2. Sign up for a free account
3. Create a workspace (or use the default one)

### 2. Get Your Clockify API Key

1. Log in to [Clockify](https://app.clockify.me)
2. Click your **profile icon** (bottom-left corner)
3. Go to **Profile Settings**
4. Scroll down to **API** section (or go to **Advanced** tab)
5. Click **Generate** to create an API key
6. **Copy the API key** — you'll need it for setup

> **Important:** Keep your API key private. Anyone with this key can access your Clockify data.

---

## Option A: Built-in PWA Integration

### Setup

1. Open Kerika in your browser
2. Go to **Account Preferences** (click your avatar → Preferences)
3. Scroll down to the **Clockify Time Tracking** section
4. Paste your **Clockify API key** in the input field
5. Click **Connect**
6. You should see a green "Connected" status with your name and workspace

### Using the Timer

#### Start Tracking Time

1. Open any **card** on a board
2. In the card detail header (next to Status, Due Date, Tags), you'll see a **play button (▶)**
3. Click the **play button** to start the timer
4. The button turns **red** and shows elapsed time: `00:00:00`
5. A Clockify **project** is automatically created for the board (if it doesn't exist)
6. A Clockify **task** is automatically created for the card (if it doesn't exist)

#### Stop Tracking Time

1. While the timer is running, click the **stop button (■)** on the card
2. The time entry is saved to Clockify
3. Total logged time appears next to the button

#### View Logged Time

- **On card:** Total time is displayed next to the timer button
- **In Clockify:** Open [Clockify Dashboard](https://app.clockify.me) for detailed reports, charts, and exports

### How Data Maps

| Kerika | Clockify |
|--------|----------|
| Board name | Project name |
| Card title | Task name |
| Your account | Team member |
| Timer start/stop | Time entry |

### Notes

- Only **one timer** can run at a time across all cards
- If a timer is running on another card, the play button is **disabled** on other cards
- Timer data is stored in **Clockify** (not in Kerika)
- Board/card → project/task mappings are stored in your **browser's localStorage**
- If you clear browser data, mappings are lost (but time entries remain safe in Clockify)
- Timer works only in the **active browser tab** — it doesn't sync across devices

### Disconnecting

1. Go to **Account Preferences**
2. In the **Clockify Time Tracking** section, click **Disconnect**
3. Your API key and local mappings are removed
4. Your time entries in Clockify are **not** deleted

---

## Option B: Chrome Extension

### Installation

#### From Source (Developer Mode)

1. Download or clone the extension:
   ```bash
   git clone https://github.com/shakil-mansuri-dream/kerika-clockify-extension.git
   ```
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top-right corner)
4. Click **Load unpacked**
5. Select the `kerika-clockify-extension` folder
6. The extension icon appears in your Chrome toolbar

> **Note:** You may need to convert `icons/icon.svg` to PNG format (16x16, 48x48, 128x128) for the icon to display properly. See `icons/README.md` for instructions.

### Setup

1. Click the **extension icon** in Chrome toolbar
2. Click **Open Settings** (or right-click the icon → Options)
3. In the **Clockify Connection** section:
   - Paste your **Clockify API key**
   - Click **Connect**
4. You should see a green "Connected" status with your name and workspace
5. Optionally configure preferences:
   - ✅ Auto-create Clockify projects for Kerika boards
   - ✅ Auto-create Clockify tasks for Kerika cards

### Using the Timer

#### From Card Detail View

1. Navigate to any Kerika board and **open a card**
2. A **timer button** is injected into the card detail header (next to status/due date)
3. Click **▶ (play)** to start tracking time
4. The button turns red and shows elapsed time
5. Click **■ (stop)** to stop and save the time entry
6. **Total time** logged for the card is displayed below the button

#### From Extension Popup

1. Navigate to a Kerika card in your browser
2. Click the **extension icon** in Chrome toolbar
3. The popup shows:
   - Connection status
   - Current card name (detected from the page)
   - Timer display
4. Click **Start Timer** or **Stop Timer**
5. The extension badge shows elapsed time while a timer is running

#### Badge Indicator

- When a timer is running, the extension icon shows a **red badge** with elapsed time
- This is visible even when you're not on a Kerika page

### How It Detects Cards

The extension reads the current page to find:

- **Board ID and name** — from the URL (`/{accountId}/board/{boardId}`) and page elements
- **Card ID and title** — from the URL (`/{accountId}/board/{boardId}/{cardId}`) and card detail dialog

This happens automatically whenever you navigate to a board or open a card.

### Extension Permissions

| Permission | Why |
|-----------|-----|
| `storage` | Store your API key and preferences (synced across Chrome instances) |
| `alarms` | Update timer badge periodically |
| `*.kerika.com`, `*.kerika.net` | Detect board/card context and inject timer UI |
| `api.clockify.me` | Make Clockify API calls |

### Cross-Device Sync

- Your **API key and preferences** sync across Chrome instances via `chrome.storage.sync`
- **Board/card mappings** are stored locally per device
- **Timer state** is per-device (starting a timer on one device doesn't affect another)

### Disconnecting

1. Click the extension icon → **Settings**
2. Click **Disconnect**
3. Your API key is removed from Chrome storage
4. Your time entries in Clockify are **not** deleted

### Uninstalling

1. Go to `chrome://extensions/`
2. Find "Kerika Time Tracker"
3. Click **Remove**

---

## Viewing Time Reports in Clockify

Both approaches create the same data structure in Clockify:

### Dashboard

1. Go to [app.clockify.me](https://app.clockify.me)
2. Click **Time Tracker** to see recent entries
3. Click **Reports** for summaries

### Reports

- **Summary Report** — total time by project (board) and task (card)
- **Detailed Report** — individual time entries with start/stop times
- **Weekly Report** — time grouped by week

### Filtering

- Filter by **Project** to see time for a specific Kerika board
- Filter by **Task** to see time for a specific Kerika card
- Filter by **Team Member** for multi-user tracking
- Export reports as **PDF**, **CSV**, or **Excel**

---

## Troubleshooting

### Timer Button Not Showing

| Issue | Solution |
|-------|----------|
| **PWA:** No timer button on card | Check that Clockify is connected in Account Preferences |
| **Extension:** No timer injected | Refresh the page; check extension is enabled at `chrome://extensions/` |
| **Extension:** Button in wrong place | The extension tries multiple injection points; report if layout is broken |

### Connection Failed

| Issue | Solution |
|-------|----------|
| "Failed to connect" error | Verify your API key is correct (no extra spaces) |
| API key expired | Generate a new key at [Clockify Settings](https://app.clockify.me/user/preferences#advanced) |
| Network error | Check your internet connection; Clockify API may be down |

### Timer Issues

| Issue | Solution |
|-------|----------|
| Timer not starting | Ensure no other timer is running (only one at a time) |
| Timer running but no entry in Clockify | Check Clockify dashboard; there may be a network delay |
| Timer button disabled | Another timer is running on a different card — stop it first |
| Time not showing on card | Click on the card again to refresh time entries |

### Data Issues

| Issue | Solution |
|-------|----------|
| Duplicate projects in Clockify | This can happen if board name changes; merge projects in Clockify |
| Wrong project/task mapping | Clear browser localStorage (PWA) or extension storage, then reconnect |
| Lost mappings after clearing browser | Time entries are safe in Clockify; mappings will be recreated on next use |

---

## FAQ

**Q: Is Clockify free?**
A: Yes, Clockify has a free tier with unlimited time tracking, projects, and users.

**Q: Can multiple team members track time on the same card?**
A: Yes. Each person connects their own Clockify account. Time entries are per-user.

**Q: Does this change anything in Kerika's database?**
A: No. Both approaches are read-only with respect to Kerika. All time data lives in Clockify.

**Q: Can I use both the PWA integration and Chrome extension?**
A: Yes, but avoid running timers from both simultaneously as they create separate entries in Clockify.

**Q: What happens if I close my browser while a timer is running?**
A: The timer continues in Clockify. You'll need to stop it from the Clockify app or website.

**Q: Does the timer auto-start when I change card status to "In Progress"?**
A: Not yet. This is a planned feature for a future release.

**Q: Can I edit time entries from Kerika?**
A: No. Use the [Clockify app](https://app.clockify.me) to edit, delete, or adjust time entries.
