const BASE_URL = 'https://api.clockify.me/api/v1';

// --- Clockify API ---

async function apiRequest(apiKey, path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Clockify API ${response.status}: ${text}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function validateApiKey(apiKey) {
  return apiRequest(apiKey, '/user');
}

async function getWorkspaces(apiKey) {
  return apiRequest(apiKey, '/workspaces');
}

async function findOrCreateProject(apiKey, workspaceId, name) {
  const projects = await apiRequest(apiKey, `/workspaces/${workspaceId}/projects?name=${encodeURIComponent(name)}`);
  const existing = projects.find((p) => p.name === name);
  if (existing) return existing;
  return apiRequest(apiKey, `/workspaces/${workspaceId}/projects`, {
    method: 'POST',
    body: JSON.stringify({ name, isPublic: false }),
  });
}

async function findOrCreateTask(apiKey, workspaceId, projectId, name) {
  const tasks = await apiRequest(apiKey, `/workspaces/${workspaceId}/projects/${projectId}/tasks?name=${encodeURIComponent(name)}`);
  const existing = tasks.find((t) => t.name === name);
  if (existing) return existing;
  return apiRequest(apiKey, `/workspaces/${workspaceId}/projects/${projectId}/tasks`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

async function startTimeEntry(apiKey, workspaceId, { projectId, taskId, description }) {
  return apiRequest(apiKey, `/workspaces/${workspaceId}/time-entries`, {
    method: 'POST',
    body: JSON.stringify({ start: new Date().toISOString(), projectId, taskId, description: description || '' }),
  });
}

async function stopTimeEntry(apiKey, workspaceId, userId) {
  return apiRequest(apiKey, `/workspaces/${workspaceId}/user/${userId}/time-entries`, {
    method: 'PATCH',
    body: JSON.stringify({ end: new Date().toISOString() }),
  });
}

async function getTimeEntries(apiKey, workspaceId, userId, { projectId, taskId } = {}) {
  let path = `/workspaces/${workspaceId}/user/${userId}/time-entries?page-size=50`;
  if (projectId) path += `&project=${projectId}`;
  if (taskId) path += `&task=${taskId}`;
  return apiRequest(apiKey, path);
}

// --- State ---

let timerState = {
  running: false,
  cardId: null,
  cardTitle: null,
  boardId: null,
  boardName: null,
  startTime: null,
  timeEntryId: null,
};

// --- Timer tick via alarms ---

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'clockify-timer-tick' && timerState.running) {
    const elapsed = Math.floor((Date.now() - timerState.startTime) / 1000);
    const h = Math.floor(elapsed / 3600);
    const m = Math.floor((elapsed % 3600) / 60);
    const s = elapsed % 60;
    const badge = h > 0 ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
    chrome.action.setBadgeText({ text: badge });
    chrome.action.setBadgeBackgroundColor({ color: '#e74c3c' });
  }
});

function startTickAlarm() {
  // Alarms minimum interval is 0.5 minutes in MV3, so we use a workaround
  // For badge updates, we rely on popup/content script polling
  chrome.alarms.create('clockify-timer-tick', { periodInMinutes: 0.5 });
}

function stopTickAlarm() {
  chrome.alarms.clear('clockify-timer-tick');
  chrome.action.setBadgeText({ text: '' });
}

// --- Helpers ---

async function getConfig() {
  const data = await chrome.storage.sync.get(['apiKey', 'userId', 'userName', 'userEmail', 'workspaceId', 'workspaceName']);
  return data;
}

async function getMappings() {
  const data = await chrome.storage.local.get(['boardMappings', 'cardMappings']);
  return {
    boards: data.boardMappings || {},
    cards: data.cardMappings || {},
  };
}

async function saveMappings(boards, cards) {
  await chrome.storage.local.set({ boardMappings: boards, cardMappings: cards });
}

// --- Message handler ---

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch((err) => sendResponse({ error: err.message }));
  return true; // async response
});

async function handleMessage(msg) {
  switch (msg.type) {
    case 'VALIDATE_API_KEY': {
      const user = await validateApiKey(msg.apiKey);
      const workspaces = await getWorkspaces(msg.apiKey);
      const ws = workspaces[0];
      await chrome.storage.sync.set({
        apiKey: msg.apiKey,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        workspaceId: ws.id,
        workspaceName: ws.name,
      });
      return { success: true, user: { id: user.id, name: user.name, email: user.email }, workspace: { id: ws.id, name: ws.name } };
    }

    case 'GET_CONNECTION': {
      const config = await getConfig();
      if (config.apiKey && config.userId) {
        return { connected: true, user: { id: config.userId, name: config.userName, email: config.userEmail }, workspace: { id: config.workspaceId, name: config.workspaceName } };
      }
      return { connected: false };
    }

    case 'DISCONNECT': {
      await chrome.storage.sync.remove(['apiKey', 'userId', 'userName', 'userEmail', 'workspaceId', 'workspaceName']);
      await chrome.storage.local.remove(['boardMappings', 'cardMappings']);
      timerState = { running: false, cardId: null, cardTitle: null, boardId: null, boardName: null, startTime: null, timeEntryId: null };
      stopTickAlarm();
      return { success: true };
    }

    case 'START_TIMER': {
      const config = await getConfig();
      if (!config.apiKey) return { error: 'Not connected' };

      const project = await findOrCreateProject(config.apiKey, config.workspaceId, msg.boardName || msg.boardId);
      const task = await findOrCreateTask(config.apiKey, config.workspaceId, project.id, msg.cardTitle || msg.cardId);

      // Save mappings
      const mappings = await getMappings();
      mappings.boards[msg.boardId] = project.id;
      mappings.cards[msg.cardId] = task.id;
      await saveMappings(mappings.boards, mappings.cards);

      const entry = await startTimeEntry(config.apiKey, config.workspaceId, {
        projectId: project.id,
        taskId: task.id,
        description: msg.cardTitle || '',
      });

      timerState = {
        running: true,
        cardId: msg.cardId,
        cardTitle: msg.cardTitle,
        boardId: msg.boardId,
        boardName: msg.boardName,
        startTime: Date.now(),
        timeEntryId: entry.id,
      };

      startTickAlarm();
      return { success: true, timerState };
    }

    case 'STOP_TIMER': {
      const config = await getConfig();
      if (!config.apiKey || !timerState.running) return { error: 'No timer running' };

      await stopTimeEntry(config.apiKey, config.workspaceId, config.userId);
      const stoppedCardId = timerState.cardId;
      timerState = { running: false, cardId: null, cardTitle: null, boardId: null, boardName: null, startTime: null, timeEntryId: null };
      stopTickAlarm();
      return { success: true, stoppedCardId };
    }

    case 'GET_STATUS': {
      if (timerState.running) {
        const elapsed = Math.floor((Date.now() - timerState.startTime) / 1000);
        return { ...timerState, elapsed };
      }
      return { running: false };
    }

    case 'GET_TIME_ENTRIES': {
      const config = await getConfig();
      if (!config.apiKey) return { error: 'Not connected' };

      const mappings = await getMappings();
      const projectId = mappings.boards[msg.boardId];
      const taskId = mappings.cards[msg.cardId];

      const entries = await getTimeEntries(config.apiKey, config.workspaceId, config.userId, {
        projectId: projectId || undefined,
        taskId: taskId || undefined,
      });
      return { entries };
    }

    default:
      return { error: 'Unknown message type' };
  }
}
