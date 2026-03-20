document.addEventListener('DOMContentLoaded', async () => {
  const connectedView = document.getElementById('connected-view');
  const disconnectedView = document.getElementById('disconnected-view');
  const userInfo = document.getElementById('user-info');
  const timerCardName = document.getElementById('timer-card-name');
  const timerDisplay = document.getElementById('timer-display');
  const startBtn = document.getElementById('start-btn');
  const stopBtn = document.getElementById('stop-btn');
  const noContext = document.getElementById('no-context');
  const openSettingsBtn = document.getElementById('open-settings-btn');
  const settingsLink = document.getElementById('settings-link');

  // Open settings
  function openSettings() {
    chrome.runtime.openOptionsPage();
  }
  openSettingsBtn.addEventListener('click', openSettings);
  settingsLink.addEventListener('click', (e) => {
    e.preventDefault();
    openSettings();
  });

  // Check connection
  const conn = await chrome.runtime.sendMessage({ type: 'GET_CONNECTION' });
  if (!conn.connected) {
    disconnectedView.classList.remove('hidden');
    connectedView.classList.add('hidden');
    return;
  }

  disconnectedView.classList.add('hidden');
  connectedView.classList.remove('hidden');
  userInfo.textContent = `${conn.user.name} · ${conn.workspace.name}`;

  // Get current tab context
  let tabContext = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.__kerikaClockifyContext,
      });
      if (results && results[0] && results[0].result) {
        tabContext = results[0].result;
      }
    }
  } catch (e) {
    // Not on a Kerika page
  }

  async function updateUI() {
    const status = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });

    if (status.running) {
      const elapsed = status.elapsed || 0;
      timerCardName.textContent = status.cardTitle || status.cardId || 'Unknown card';
      timerDisplay.textContent = formatTime(elapsed);
      timerDisplay.classList.add('running');
      startBtn.classList.add('hidden');
      stopBtn.classList.remove('hidden');
      noContext.classList.add('hidden');
    } else {
      timerDisplay.textContent = '00:00:00';
      timerDisplay.classList.remove('running');
      stopBtn.classList.add('hidden');

      if (tabContext && tabContext.cardId) {
        timerCardName.textContent = tabContext.cardTitle || tabContext.cardId;
        startBtn.classList.remove('hidden');
        startBtn.disabled = false;
        noContext.classList.add('hidden');
      } else {
        timerCardName.textContent = 'No timer running';
        startBtn.classList.add('hidden');
        noContext.classList.remove('hidden');
      }
    }
  }

  // Start timer
  startBtn.addEventListener('click', async () => {
    if (!tabContext || !tabContext.cardId) return;
    startBtn.disabled = true;
    await chrome.runtime.sendMessage({
      type: 'START_TIMER',
      cardId: tabContext.cardId,
      cardTitle: tabContext.cardTitle || tabContext.cardId,
      boardId: tabContext.boardId,
      boardName: tabContext.boardName || tabContext.boardId,
    });
    await updateUI();
  });

  // Stop timer
  stopBtn.addEventListener('click', async () => {
    stopBtn.disabled = true;
    await chrome.runtime.sendMessage({ type: 'STOP_TIMER' });
    await updateUI();
    stopBtn.disabled = false;
  });

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // Initial update and poll
  await updateUI();
  setInterval(updateUI, 1000);
});
