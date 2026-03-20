/**
 * Timer Injector
 * Injects Clockify timer controls into Kerika's card detail view.
 */
(function () {
  'use strict';

  const TIMER_CONTAINER_ID = 'clockify-timer-container';
  let pollInterval = null;
  let currentCardId = null;

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatTimeShort(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function createTimerElement() {
    const container = document.createElement('div');
    container.id = TIMER_CONTAINER_ID;
    container.className = 'kerika-clockify-timer';
    container.innerHTML = `
      <button class="clockify-timer-trigger" title="Start Timer">
        <svg class="play-icon" viewBox="0 0 24 24" width="16" height="16"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
        <svg class="stop-icon" viewBox="0 0 24 24" width="16" height="16" style="display:none"><path d="M6 6h12v12H6z" fill="currentColor"/></svg>
        <span class="timer-display"></span>
      </button>
      <span class="clockify-time-total"></span>
    `;
    return container;
  }

  function getTimerButton() {
    return document.getElementById(TIMER_CONTAINER_ID);
  }

  async function updateTimerUI() {
    const btn = getTimerButton();
    if (!btn) return;

    const ctx = window.__kerikaClockifyContext || {};
    const trigger = btn.querySelector('.clockify-timer-trigger');
    const playIcon = btn.querySelector('.play-icon');
    const stopIcon = btn.querySelector('.stop-icon');
    const display = btn.querySelector('.timer-display');
    const totalEl = btn.querySelector('.clockify-time-total');

    try {
      const status = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });

      if (status.running && status.cardId === ctx.cardId) {
        // Timer running for this card
        trigger.classList.add('running');
        trigger.classList.remove('disabled');
        trigger.title = 'Stop Timer';
        trigger.disabled = false;
        playIcon.style.display = 'none';
        stopIcon.style.display = '';
        display.textContent = formatTime(status.elapsed || 0);
      } else if (status.running) {
        // Timer running for another card
        trigger.classList.remove('running');
        trigger.classList.add('disabled');
        trigger.title = `Timer running on: ${status.cardTitle || 'another card'}`;
        trigger.disabled = true;
        playIcon.style.display = '';
        stopIcon.style.display = 'none';
        display.textContent = '';
      } else {
        // No timer running
        trigger.classList.remove('running', 'disabled');
        trigger.title = 'Start Timer';
        trigger.disabled = false;
        playIcon.style.display = '';
        stopIcon.style.display = 'none';
        display.textContent = '';
      }

      // Load total time for card
      if (ctx.cardId && ctx.boardId) {
        const result = await chrome.runtime.sendMessage({ type: 'GET_TIME_ENTRIES', cardId: ctx.cardId, boardId: ctx.boardId });
        if (result.entries && result.entries.length > 0) {
          const totalSeconds = result.entries.reduce((sum, entry) => {
            if (!entry.timeInterval || !entry.timeInterval.start) return sum;
            const start = new Date(entry.timeInterval.start).getTime();
            const end = entry.timeInterval.end ? new Date(entry.timeInterval.end).getTime() : Date.now();
            return sum + Math.floor((end - start) / 1000);
          }, 0);
          totalEl.textContent = totalSeconds > 0 ? `Total: ${formatTimeShort(totalSeconds)}` : '';
        } else {
          totalEl.textContent = '';
        }
      }
    } catch (e) {
      // Extension context may be invalidated
      console.debug('Clockify timer update failed:', e);
    }
  }

  async function onTimerClick() {
    const ctx = window.__kerikaClockifyContext || {};

    try {
      // Check connection first
      const conn = await chrome.runtime.sendMessage({ type: 'GET_CONNECTION' });
      if (!conn.connected) {
        alert('Please connect your Clockify account in the extension settings.');
        return;
      }

      const status = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });

      if (status.running && status.cardId === ctx.cardId) {
        await chrome.runtime.sendMessage({ type: 'STOP_TIMER' });
      } else if (!status.running && ctx.cardId) {
        await chrome.runtime.sendMessage({
          type: 'START_TIMER',
          cardId: ctx.cardId,
          cardTitle: ctx.cardTitle || ctx.cardId,
          boardId: ctx.boardId,
          boardName: ctx.boardName || ctx.boardId,
        });
      }

      // Update UI immediately
      await updateTimerUI();
    } catch (e) {
      console.error('Clockify timer action failed:', e);
    }
  }

  function injectTimer() {
    const ctx = window.__kerikaClockifyContext || {};
    if (!ctx.isCardDetailOpen || !ctx.cardId) {
      removeTimer();
      return;
    }

    // Don't re-inject for same card
    if (currentCardId === ctx.cardId && getTimerButton()) return;

    removeTimer();
    currentCardId = ctx.cardId;

    // Find the injection point: .action-btn-row .status-due-date-tags-container
    // Since Kerika uses shadow DOM, we need to find the right container
    const cardDialog = document.querySelector('card-detail-desktop-dialog');
    if (!cardDialog) return;

    // Try shadow root first, then light DOM
    const root = cardDialog.shadowRoot || cardDialog;
    const statusContainer = root.querySelector('.status-due-date-tags-container');
    const actionRow = root.querySelector('.action-btn-row');

    const target = statusContainer || actionRow;
    if (!target) {
      // Fallback: inject at a visible location
      const header = root.querySelector('header');
      if (header) {
        const timer = createTimerElement();
        timer.querySelector('.clockify-timer-trigger').addEventListener('click', onTimerClick);
        header.appendChild(timer);
      }
      return;
    }

    const timer = createTimerElement();
    timer.querySelector('.clockify-timer-trigger').addEventListener('click', onTimerClick);
    target.appendChild(timer);

    // Start polling for timer status
    startPolling();
    updateTimerUI();
  }

  function removeTimer() {
    const existing = document.getElementById(TIMER_CONTAINER_ID);
    if (existing) existing.remove();

    // Also check shadow roots
    const cardDialog = document.querySelector('card-detail-desktop-dialog');
    if (cardDialog) {
      const root = cardDialog.shadowRoot || cardDialog;
      const shadowTimer = root.querySelector(`#${TIMER_CONTAINER_ID}`);
      if (shadowTimer) shadowTimer.remove();
    }

    currentCardId = null;
    stopPolling();
  }

  function startPolling() {
    stopPolling();
    pollInterval = setInterval(updateTimerUI, 1000);
  }

  function stopPolling() {
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
  }

  // Listen for context changes
  window.addEventListener('kerika-clockify-context-changed', () => {
    injectTimer();
  });

  // Observe DOM for card detail dialog changes
  const observer = new MutationObserver(() => {
    const ctx = window.__kerikaClockifyContext || {};
    const cardDialog = document.querySelector('card-detail-desktop-dialog');
    const isOpen = !!(cardDialog && cardDialog.offsetParent);

    if (isOpen && ctx.cardId && currentCardId !== ctx.cardId) {
      injectTimer();
    } else if (!isOpen && currentCardId) {
      removeTimer();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true, attributes: true });

  // Initial check with delay to let Kerika render
  setTimeout(injectTimer, 1500);
})();
