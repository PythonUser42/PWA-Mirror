import './styles/main.css';
import { wsClient } from './services/websocket.js';
import { appState, AppState, generateUUID, MessageAttachment, clearAllSessionsFromStorage } from './services/state.js';
import { renderLogin } from './components/login.js';
import { renderSessions } from './components/sessions.js';
import { renderChat, renderMessagesOnly, renderActionButton, rotateStatusPhrase } from './components/chat.js';

const app = document.getElementById('app')!;

// Theme management
const THEME_KEY = 'pwa-mirror-theme';

function initTheme() {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  }
}

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  if (currentTheme === 'light') {
    document.documentElement.removeAttribute('data-theme');
    localStorage.setItem(THEME_KEY, 'dark');
  } else {
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.setItem(THEME_KEY, 'light');
  }
}

// Initialize theme on load
initTheme();

// Visual viewport handling for mobile keyboard
function setupViewportHandler() {
  const appEl = document.getElementById('app');
  if (!appEl) return;

  const updateViewport = () => {
    if (window.visualViewport) {
      const vh = window.visualViewport.height;
      const offsetTop = window.visualViewport.offsetTop;

      // Set the app height to match visual viewport
      appEl.style.height = `${vh}px`;
      // Translate the app to stay in view when iOS scrolls the page
      appEl.style.transform = `translateY(${offsetTop}px)`;
    } else {
      appEl.style.height = `${window.innerHeight}px`;
      appEl.style.transform = '';
    }
  };

  // Initial set
  updateViewport();

  // Listen to visual viewport changes (keyboard open/close)
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateViewport);
    window.visualViewport.addEventListener('scroll', updateViewport);
  }

  // Fallback for browsers without visual viewport
  window.addEventListener('resize', updateViewport);
}

setupViewportHandler();

// Pending attachments for the current message
let pendingAttachments: MessageAttachment[] = [];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

// Read file as base64
function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Remove the data URL prefix (e.g., "data:image/png;base64,")
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Render pending attachments preview
function renderPendingAttachments(): void {
  const container = document.getElementById('pending-attachments');
  if (!container) return;

  if (pendingAttachments.length === 0) {
    container.innerHTML = '';
    container.style.display = 'none';
    return;
  }

  container.style.display = 'flex';
  container.innerHTML = pendingAttachments.map(att => `
    <div class="pending-attachment" data-id="${att.id}">
      <img src="data:${att.type};base64,${att.data}" alt="${escapeHtml(att.filename)}" />
      <button class="remove-attachment" data-id="${att.id}" aria-label="Remove">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>
  `).join('');
}

// Subscribe to state changes
appState.subscribe((state: AppState) => {
  render(state);
});

// ============================================
// EVENT DELEGATION - handlers attached to document body
// ============================================
function setupGlobalEventDelegation() {
  let handledByTouch = false;

  // Helper to send chat message - exposed globally for onclick handlers
  let lastSendTime = 0;
  const sendChatMessage = () => {
    // Debounce - prevent double sends within 500ms
    const now = Date.now();
    if (now - lastSendTime < 500) {
      return;
    }
    lastSendTime = now;

    const input = document.getElementById('chat-input') as HTMLTextAreaElement;
    const content = input?.value.trim();
    const state = appState.getState();

    const hasContent = content && content.length > 0;
    const hasAttachments = pendingAttachments.length > 0;

    if ((hasContent || hasAttachments) && state.currentSessionId && !state.isLoading) {
      // Prepare attachments for sending
      const attachmentsToSend = hasAttachments ? [...pendingAttachments] : undefined;

      // Add user message to UI
      appState.addMessage({
        id: generateUUID(),
        role: 'user',
        content: content || '',
        attachments: attachmentsToSend,
        timestamp: new Date(),
      });

      // Send to server
      wsClient.send({
        type: 'user_message',
        sessionId: state.currentSessionId,
        content: content || '',
        attachments: attachmentsToSend,
      });

      // Clear input, attachments, and mark session as loading
      input.value = '';
      input.style.height = 'auto';
      pendingAttachments = [];
      renderPendingAttachments();
      appState.setSessionLoading(state.currentSessionId, true);
    }
  };

  // Expose globally for inline onclick handlers (mobile compatibility)
  (window as unknown as { sendChatMessage: typeof sendChatMessage; appState: typeof appState }).sendChatMessage = sendChatMessage;
  (window as unknown as { appState: typeof appState }).appState = appState;

  // Touch events for mobile - touchend is most reliable on iOS
  document.addEventListener('touchend', (e) => {
    const target = e.target as HTMLElement;
    const sendBtn = target.closest('#send-btn');
    if (sendBtn) {
      e.preventDefault();
      handledByTouch = true;
      sendChatMessage();
      setTimeout(() => { handledByTouch = false; }, 500);
    }

    const stopBtn = target.closest('#stop-btn');
    if (stopBtn) {
      e.preventDefault();
      handledByTouch = true;
      const state = appState.getState();
      if (state.currentSessionId && state.isLoading) {
        wsClient.send({ type: 'session_cancel', sessionId: state.currentSessionId });
      }
      setTimeout(() => { handledByTouch = false; }, 500);
    }

    // Clear sessions button
    const clearBtn = target.closest('#clear-sessions-btn');
    if (clearBtn) {
      e.preventDefault();
      handledByTouch = true;
      if (confirm('Clear all sessions? This will terminate any running Claude processes.')) {
        clearAllSessionsFromStorage();
        wsClient.send({ type: 'sessions_clear' });
      }
      setTimeout(() => { handledByTouch = false; }, 500);
    }
  }, { passive: false });

  // Click events (for mouse/desktop)
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    // Send button
    const sendBtn = target.closest('#send-btn');
    if (sendBtn) {
      e.preventDefault();
      if (!handledByTouch) {
        sendChatMessage();
      }
      return;
    }

    // Stop button
    const stopBtn = target.closest('#stop-btn');
    if (stopBtn) {
      e.preventDefault();
      const state = appState.getState();
      if (state.currentSessionId && state.isLoading) {
        wsClient.send({ type: 'session_cancel', sessionId: state.currentSessionId });
      }
      return;
    }

    // Back button
    if (target.closest('#back-btn')) {
      const state = appState.getState();
      // Clear loading state for current session before navigating away
      if (state.currentSessionId) {
        appState.setSessionLoading(state.currentSessionId, false);
      }
      appState.setState({ screen: 'sessions', currentSessionId: null, messages: [], isLoading: false });
      wsClient.send({ type: 'session_list' });
      return;
    }

    // Theme toggle button
    if (target.closest('#theme-toggle')) {
      toggleTheme();
      return;
    }

    // Session cards
    const sessionCard = target.closest('.session-card') as HTMLElement;
    if (sessionCard) {
      const sessionId = sessionCard.getAttribute('data-session-id');
      if (sessionId) {
        appState.setState({ isLoading: true });
        wsClient.send({ type: 'session_connect', sessionId });
      }
      return;
    }

    // New session button
    if (target.closest('#new-session-btn')) {
      showDirectoryPicker();
      return;
    }

    // Clear sessions button
    if (target.closest('#clear-sessions-btn')) {
      if (!handledByTouch) {
        if (confirm('Clear all sessions? This will terminate any running Claude processes.')) {
          clearAllSessionsFromStorage();
          wsClient.send({ type: 'sessions_clear' });
        }
      }
      return;
    }

    // Tool header click - expand/collapse tool details (supports both old and new formats)
    const toolHeader = target.closest('.tool-header, .tools-header') as HTMLElement;
    if (toolHeader) {
      const toolId = toolHeader.getAttribute('data-tool-id');
      if (toolId) {
        appState.toggleToolExpanded(toolId);
      }
      return;
    }

    // Attach button click - open file picker
    if (target.closest('#attach-btn')) {
      const fileInput = document.getElementById('image-input') as HTMLInputElement;
      fileInput?.click();
      return;
    }

    // Remove attachment button click
    const removeBtn = target.closest('.remove-attachment') as HTMLElement;
    if (removeBtn) {
      const attachmentId = removeBtn.getAttribute('data-id');
      if (attachmentId) {
        pendingAttachments = pendingAttachments.filter(a => a.id !== attachmentId);
        renderPendingAttachments();
      }
      return;
    }

    // Copy code button click
    const copyBtn = target.closest('.copy-code-btn') as HTMLElement;
    if (copyBtn) {
      e.preventDefault();
      const codeId = copyBtn.getAttribute('data-code-id');
      if (codeId) {
        const codeEl = document.getElementById(codeId);
        if (codeEl) {
          navigator.clipboard.writeText(codeEl.textContent || '').then(() => {
            copyBtn.classList.add('copied');
            setTimeout(() => copyBtn.classList.remove('copied'), 2000);
          });
        }
      }
      return;
    }
  });

  // Paste handler for images
  document.addEventListener('paste', async (e) => {
    const target = e.target as HTMLElement;
    // Only handle paste in chat input or when focused on chat screen
    if (target.id !== 'chat-input' && !target.closest('.chat-screen')) return;

    const items = e.clipboardData?.items;
    if (!items) return;

    for (const item of Array.from(items)) {
      if (!item.type.startsWith('image/')) continue;

      const file = item.getAsFile();
      if (!file) continue;

      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        console.warn(`[Chat] Pasted image too large: ${file.size} bytes`);
        continue;
      }

      try {
        const base64 = await readFileAsBase64(file);
        pendingAttachments.push({
          id: generateUUID(),
          type: file.type as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
          filename: file.name || `pasted-image-${Date.now()}.png`,
          data: base64,
        });
      } catch (err) {
        console.error(`[Chat] Failed to read pasted image:`, err);
      }
    }

    if (pendingAttachments.length > 0) {
      renderPendingAttachments();
    }
  });

  // File input change handler
  document.addEventListener('change', async (e) => {
    const target = e.target as HTMLInputElement;
    if (target.id !== 'image-input') return;

    const files = target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        console.warn(`[Chat] File too large: ${file.name} (${file.size} bytes)`);
        continue;
      }

      // Validate file type
      if (!file.type.startsWith('image/')) {
        console.warn(`[Chat] Not an image: ${file.name}`);
        continue;
      }

      try {
        const base64 = await readFileAsBase64(file);
        pendingAttachments.push({
          id: generateUUID(),
          type: file.type as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
          filename: file.name,
          data: base64,
        });
      } catch (err) {
        console.error(`[Chat] Failed to read file: ${file.name}`, err);
      }
    }

    renderPendingAttachments();
    target.value = ''; // Reset input so same file can be selected again
  });

  // Keyboard events
  document.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });

  // Input events for textarea auto-resize
  document.addEventListener('input', (e) => {
    const target = e.target as HTMLTextAreaElement;
    if (target.id === 'chat-input') {
      target.style.height = 'auto';
      target.style.height = Math.min(target.scrollHeight, 120) + 'px';
    }
  });
}

// Setup delegation once
setupGlobalEventDelegation();

// Handle WebSocket messages
wsClient.onMessage((message) => {
  appState.handleServerMessage(message);

  // When a project is created, automatically start a session in it
  if (message.type === 'project_created') {
    const skipPermissions = (window as unknown as { pendingSkipPermissions?: boolean }).pendingSkipPermissions ?? false;
    delete (window as unknown as { pendingSkipPermissions?: boolean }).pendingSkipPermissions;
    wsClient.send({ type: 'session_create', workingDirectory: message.path, skipPermissions });
  }
});

// Connect to WebSocket
async function init() {
  try {
    await wsClient.connect();
    appState.setState({ isConnected: true });

    // If we have a stored token and are authenticated, go to sessions
    if (wsClient.isAuthenticated) {
      appState.setState({ isAuthenticated: true, screen: 'sessions' });
      wsClient.send({ type: 'session_list' });
      wsClient.send({ type: 'get_project_dirs' });
    }
  } catch (e) {
    console.error('Failed to connect:', e);
    appState.setState({ isConnected: false });
  }
}

// Track current screen to detect screen changes vs. in-screen updates
let currentScreen: AppState['screen'] | null = null;

function render(state: AppState) {
  const screenChanged = currentScreen !== state.screen;
  currentScreen = state.screen;

  switch (state.screen) {
    case 'login':
      app.innerHTML = renderLogin(state);
      attachLoginHandlers();
      break;
    case 'sessions':
      app.innerHTML = renderSessions(state);
      // Handlers via event delegation
      break;
    case 'chat':
      if (screenChanged) {
        // Full render when entering chat screen
        app.innerHTML = renderChat(state);
        // Reset loading state tracker for incremental updates
        prevIsLoading = state.isLoading;
      } else {
        // Incremental update: only update messages area, preserve input
        updateChatMessages(state);
      }
      scrollToBottom();
      break;
  }
}

// Track previous loading state to detect changes
let prevIsLoading = false;

// Update only the messages container without touching the input
function updateChatMessages(state: AppState) {
  const messagesContainer = document.getElementById('chat-messages');
  if (!messagesContainer) return;

  messagesContainer.innerHTML = renderMessagesOnly(state);

  // Re-render the action button if loading state changed (swap stop/send)
  if (prevIsLoading !== state.isLoading) {
    prevIsLoading = state.isLoading;
    const stopBtn = document.getElementById('stop-btn');
    const sendBtn = document.getElementById('send-btn');
    const buttonToReplace = stopBtn || sendBtn;
    if (buttonToReplace) {
      buttonToReplace.outerHTML = renderActionButton(state.isLoading);
    }
  }
}

function attachLoginHandlers() {
  const form = document.getElementById('login-form');
  const input = document.getElementById('password-input') as HTMLInputElement;

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const password = input?.value;
    if (password) {
      appState.setState({ isLoading: true, error: null });
      wsClient.authenticate(password);
    }
  });
}

function showDirectoryPicker() {
  // If we already have project dirs, show immediately
  const currentState = appState.getState();
  if (currentState.projectDirs.length > 0) {
    showDirectoryModal(currentState.projectDirs);
    return;
  }

  // Request fresh project dirs and wait for response
  const unsubscribe = appState.subscribe((state) => {
    if (state.projectDirs.length > 0) {
      unsubscribe();
      showDirectoryModal(state.projectDirs);
    }
  });

  wsClient.send({ type: 'get_project_dirs' });

  // Fallback timeout in case no dirs configured
  setTimeout(() => {
    unsubscribe();
    const state = appState.getState();
    if (state.projectDirs.length === 0) {
      showDirectoryModal([]);
    }
  }, 500);
}

function showDirectoryModal(projectDirs: string[]) {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h2>Select Project Directory</h2>
      </div>
      <div class="modal-body">
        <div class="permissions-toggle-section">
          <label class="permissions-toggle">
            <input type="checkbox" id="skip-permissions-toggle" />
            <span class="toggle-slider"></span>
            <span class="toggle-label">Skip Permissions</span>
          </label>
          <div class="permissions-hint">Auto-approve all tool calls</div>
        </div>
        <div class="create-project-section">
          <div class="create-project-toggle" id="create-project-toggle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Create New Project</span>
          </div>
          <div class="create-project-form" id="create-project-form" style="display: none;">
            <input type="text" id="new-project-name" placeholder="Project name" autocomplete="off" />
            <button type="button" id="create-project-btn">Create</button>
          </div>
        </div>
        <div class="dir-list">
          ${projectDirs.length === 0
            ? '<p style="color: var(--text-muted); padding: 1rem; text-align: center;">No project directories configured. Set PROJECT_DIRS in .env</p>'
            : projectDirs.map(dir => `
              <div class="dir-option" data-path="${escapeHtml(dir)}">
                <div class="dir-option-name">${escapeHtml(dir.split('/').pop() || dir)}</div>
                <div class="dir-option-path">${escapeHtml(dir)}</div>
              </div>
            `).join('')
          }
        </div>
      </div>
      <div class="modal-close">
        <button type="button">Cancel</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // Get toggle elements
  const skipPermissionsToggle = modal.querySelector('#skip-permissions-toggle') as HTMLInputElement;

  // Helper to get skip permissions state
  const getSkipPermissions = () => skipPermissionsToggle?.checked ?? false;

  // Toggle create project form
  const toggle = modal.querySelector('#create-project-toggle');
  const form = modal.querySelector('#create-project-form') as HTMLElement;
  const nameInput = modal.querySelector('#new-project-name') as HTMLInputElement;
  const createBtn = modal.querySelector('#create-project-btn');

  toggle?.addEventListener('click', () => {
    const isVisible = form.style.display !== 'none';
    form.style.display = isVisible ? 'none' : 'flex';
    if (!isVisible) {
      nameInput?.focus();
    }
  });

  // Handle create project - store skipPermissions preference for after project is created
  const createProject = () => {
    const name = nameInput?.value.trim();
    if (name && name.length > 0) {
      appState.setState({ isLoading: true });
      // Store the preference so main.ts can use it when creating session after project_created
      (window as unknown as { pendingSkipPermissions?: boolean }).pendingSkipPermissions = getSkipPermissions();
      wsClient.send({ type: 'create_project', name });
      modal.remove();
    }
  };

  createBtn?.addEventListener('click', createProject);
  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createProject();
    }
  });

  // Handle directory selection
  modal.querySelectorAll('.dir-option').forEach((option) => {
    option.addEventListener('click', () => {
      const path = option.getAttribute('data-path');
      if (path) {
        appState.setState({ isLoading: true });
        wsClient.send({ type: 'session_create', workingDirectory: path, skipPermissions: getSkipPermissions() });
        modal.remove();
      }
    });
  });

  // Close button
  modal.querySelector('.modal-close button')?.addEventListener('click', () => {
    modal.remove();
  });

  // Click outside to close
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.remove();
    }
  });
}

function scrollToBottom() {
  const messages = document.querySelector('.chat-messages');
  if (messages) {
    messages.scrollTop = messages.scrollHeight;
  }
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Initialize
init();

// Re-render on state updates (for streaming)
let lastMessageCount = 0;
setInterval(() => {
  const state = appState.getState();
  if (state.screen === 'chat' && state.messages.length !== lastMessageCount) {
    lastMessageCount = state.messages.length;
    scrollToBottom();
  }
}, 100);

// Typewriter effect for status phrases
let currentPhrase = rotateStatusPhrase();
let charIndex = 0;
let isTyping = true;

// Type one character at a time
setInterval(() => {
  const elements = document.querySelectorAll('.whirring-text');
  if (elements.length === 0) return;

  if (isTyping) {
    charIndex++;
    const displayText = currentPhrase.slice(0, charIndex);
    elements.forEach(el => {
      el.textContent = displayText;
    });

    // Finished typing this phrase
    if (charIndex >= currentPhrase.length) {
      isTyping = false;
      // Wait 2 seconds then start new phrase
      setTimeout(() => {
        currentPhrase = rotateStatusPhrase();
        charIndex = 0;
        isTyping = true;
      }, 2000);
    }
  }
}, 50); // 50ms per character for smooth typing
