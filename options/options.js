document.addEventListener('DOMContentLoaded', async () => {
  const connectedSection = document.getElementById('connected-section');
  const disconnectedSection = document.getElementById('disconnected-section');
  const apiKeyInput = document.getElementById('api-key');
  const toggleKeyBtn = document.getElementById('toggle-key');
  const connectBtn = document.getElementById('connect-btn');
  const disconnectBtn = document.getElementById('disconnect-btn');
  const connectMessage = document.getElementById('connect-message');
  const connectedUser = document.getElementById('connected-user');
  const connectedWorkspace = document.getElementById('connected-workspace');
  const autoCreateProjects = document.getElementById('auto-create-projects');
  const autoCreateTasks = document.getElementById('auto-create-tasks');

  // Toggle API key visibility
  toggleKeyBtn.addEventListener('click', () => {
    const isPassword = apiKeyInput.type === 'password';
    apiKeyInput.type = isPassword ? 'text' : 'password';
    toggleKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
  });

  // Load preferences
  const prefs = await chrome.storage.sync.get(['autoCreateProjects', 'autoCreateTasks']);
  autoCreateProjects.checked = prefs.autoCreateProjects !== false;
  autoCreateTasks.checked = prefs.autoCreateTasks !== false;

  autoCreateProjects.addEventListener('change', () => {
    chrome.storage.sync.set({ autoCreateProjects: autoCreateProjects.checked });
  });

  autoCreateTasks.addEventListener('change', () => {
    chrome.storage.sync.set({ autoCreateTasks: autoCreateTasks.checked });
  });

  // Check connection
  async function checkConnection() {
    const conn = await chrome.runtime.sendMessage({ type: 'GET_CONNECTION' });
    if (conn.connected) {
      connectedSection.classList.remove('hidden');
      disconnectedSection.classList.add('hidden');
      connectedUser.textContent = `User: ${conn.user.name} (${conn.user.email})`;
      connectedWorkspace.textContent = `Workspace: ${conn.workspace.name}`;
    } else {
      connectedSection.classList.add('hidden');
      disconnectedSection.classList.remove('hidden');
    }
  }

  // Connect
  connectBtn.addEventListener('click', async () => {
    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) return;

    connectBtn.disabled = true;
    connectBtn.textContent = 'Connecting...';
    connectMessage.classList.add('hidden');

    try {
      const result = await chrome.runtime.sendMessage({ type: 'VALIDATE_API_KEY', apiKey });
      if (result.error) throw new Error(result.error);

      connectMessage.textContent = 'Connected successfully!';
      connectMessage.className = 'message success';
      connectMessage.classList.remove('hidden');

      await checkConnection();
    } catch (e) {
      connectMessage.textContent = `Failed to connect: ${e.message}`;
      connectMessage.className = 'message error';
      connectMessage.classList.remove('hidden');
    } finally {
      connectBtn.disabled = false;
      connectBtn.textContent = 'Connect';
    }
  });

  // Disconnect
  disconnectBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'DISCONNECT' });
    apiKeyInput.value = '';
    await checkConnection();
  });

  // Initial check
  await checkConnection();
});
