import type { AppState, Message, ToolUse } from '../services/state.js';

// Fun status phrases for the whirring indicator
const STATUS_PHRASES = [
  'Wabbering...', 'Vibing...', 'Pondering...',
  'Cogitating...', 'Ruminating...', 'Contemplating...',
  'Noodling...', 'Musing...', 'Deliberating...',
  'Percolating...', 'Brewing thoughts...', 'Scheming...',
  'Mulling it over...', 'Daydreaming...', 'Brainstorming...',
];

// Keep track of the current phrase to avoid jarring changes during re-renders
let currentPhraseIndex = 0;

function getRandomPhrase(): string {
  return STATUS_PHRASES[currentPhraseIndex];
}

// Rotate phrase periodically (called from main.ts) - returns new phrase
export function rotateStatusPhrase(): string {
  currentPhraseIndex = Math.floor(Math.random() * STATUS_PHRASES.length);
  return STATUS_PHRASES[currentPhraseIndex];
}

// Render just the action button (stop or send) for incremental updates
export function renderActionButton(isLoading: boolean): string {
  if (isLoading) {
    return `
      <button
        type="button"
        class="chat-stop-button"
        id="stop-btn"
        aria-label="Stop generation"
      >
        <svg viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="6" width="12" height="12" rx="1"/>
        </svg>
      </button>
    `;
  } else {
    return `
      <button
        type="button"
        class="chat-send-button"
        id="send-btn"
        aria-label="Send message"
        onclick="window.sendChatMessage && window.sendChatMessage()"
      >
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
        </svg>
      </button>
    `;
  }
}

// Render only the messages content (for incremental updates without destroying input)
export function renderMessagesOnly(state: AppState): string {
  const messagesHtml = state.messages.length === 0 ? `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
      </div>
      <h3 class="empty-state-title">Start a conversation</h3>
      <p class="empty-state-text">Send a message to begin</p>
    </div>
  ` : state.messages.map((msg, idx) => renderMessage(msg, idx, state.expandedToolIds)).join('');

  // Show whirring indicator when loading and no streaming message yet
  const lastMsg = state.messages[state.messages.length - 1];
  const isWaitingForResponse = state.isLoading && (!lastMsg || lastMsg.role === 'user' || !lastMsg.isStreaming);

  const loadingHtml = isWaitingForResponse ? `
    <div class="assistant-message">
      ${renderWhirringIndicator()}
    </div>
  ` : '';

  return messagesHtml + loadingHtml;
}

export function renderChat(state: AppState): string {
  const dirName = state.currentWorkingDir?.split('/').pop() || 'Session';

  return `
    <div class="chat-screen">
      <header class="chat-header">
        <button class="chat-back-button" id="back-btn" aria-label="Go back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
        <div class="chat-header-info">
          <div class="chat-header-title">${escapeHtml(dirName)}</div>
          <div class="chat-header-subtitle">
            <span class="status-dot ${state.isConnected ? 'online' : 'offline'}"></span>
            Claude Code
          </div>
        </div>
        <button class="theme-toggle" id="theme-toggle" aria-label="Toggle theme">
          <svg class="sun-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
          </svg>
          <svg class="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display: none;">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
          </svg>
        </button>
      </header>

      <div class="chat-messages" id="chat-messages">
        ${renderMessagesOnly(state)}
      </div>

      <div class="chat-input-area">
        <div id="pending-attachments" class="pending-attachments"></div>
        <div class="chat-input-wrapper">
          <input
            type="file"
            id="image-input"
            accept="image/jpeg,image/png,image/gif,image/webp"
            multiple
            hidden
          />
          <button
            type="button"
            class="attach-button"
            id="attach-btn"
            aria-label="Attach image"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
            </svg>
          </button>
          <textarea
            id="chat-input"
            class="chat-input"
            placeholder="Message"
            rows="1"
          ></textarea>
          ${state.isLoading ? `
          <button
            type="button"
            class="chat-stop-button"
            id="stop-btn"
            aria-label="Stop generation"
          >
            <svg viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="1"/>
            </svg>
          </button>
          ` : `
          <button
            type="button"
            class="chat-send-button"
            id="send-btn"
            aria-label="Send message"
            onclick="window.sendChatMessage && window.sendChatMessage()"
          >
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
            </svg>
          </button>
          `}
        </div>
      </div>
    </div>
  `;
}

function renderMessage(message: Message, index: number, expandedToolIds: Set<string>): string {
  if (message.role === 'user') {
    return renderUserMessage(message);
  }
  return renderAssistantMessage(message, expandedToolIds);
}

function renderUserMessage(message: Message): string {
  const time = message.timestamp ? formatTime(message.timestamp) : '';
  const hasAttachments = message.attachments && message.attachments.length > 0;

  const attachmentsHtml = hasAttachments ? `
    <div class="message-attachments">
      ${message.attachments!.map(att => `
        <div class="message-image">
          <img src="data:${att.type};base64,${att.data}" alt="${escapeHtml(att.filename)}" />
        </div>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="message message-user">
      <div class="message-bubble">
        ${attachmentsHtml}
        ${message.content ? formatMessageContent(message.content) : ''}
      </div>
      ${time ? `<div class="message-time">${time}</div>` : ''}
    </div>
  `;
}

function renderAssistantMessage(message: Message, expandedToolIds: Set<string>): string {
  const hasContent = message.content && message.content.trim().length > 0;
  const hasTools = message.toolUse && message.toolUse.length > 0;
  const time = message.timestamp ? formatTime(message.timestamp) : '';

  // Streaming cursor
  const streamingCursor = message.isStreaming && !hasTools ? '<span class="streaming-cursor"></span>' : '';

  // Whirring indicator for when waiting
  const isWaiting = message.isStreaming && !hasContent && !hasTools;
  const contentHtml = isWaiting
    ? `<div class="whirring-text">${getRandomPhrase()}</div>`
    : (hasContent ? formatMessageContent(message.content) + streamingCursor : '');

  // Tools section - collapsible at bottom
  let toolsHtml = '';
  if (hasTools) {
    const completedTools = message.toolUse!.filter(t => t.status === 'complete');
    const runningTools = message.toolUse!.filter(t => t.status === 'running');
    const toolCount = message.toolUse!.length;

    // Check if the tools section is expanded (use a special ID for the whole section)
    const sectionId = `tools-${message.id}`;
    const isExpanded = expandedToolIds.has(sectionId);

    // Running indicator
    const runningHtml = runningTools.length > 0 ? `
      <div class="tools-running">
        <span class="tools-running-dot"></span>
        <span>${runningTools.map(t => t.name).join(', ')}</span>
      </div>
    ` : '';

    toolsHtml = `
      <div class="tools-section">
        ${runningHtml}
        <div class="tools-header" data-tool-id="${sectionId}">
          <svg class="tools-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
          </svg>
          <span class="tools-label">Actions performed (${toolCount})</span>
          <svg class="tools-chevron ${isExpanded ? 'expanded' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>
        <div class="tools-content ${isExpanded ? 'expanded' : ''}">
          ${message.toolUse!.map(tool => renderToolItem(tool)).join('')}
        </div>
      </div>
    `;
  }

  // If streaming with tools, show activity indicator
  const activityHtml = message.isStreaming && hasTools && message.toolUse!.some(t => t.status === 'running')
    ? `<div class="bubble-activity"><span class="activity-dot"></span></div>`
    : '';

  return `
    <div class="message message-assistant">
      <div class="message-bubble">
        ${contentHtml}
        ${toolsHtml}
        ${activityHtml}
      </div>
      ${time && !message.isStreaming ? `<div class="message-time">${time}</div>` : ''}
    </div>
  `;
}

function renderToolItem(tool: ToolUse): string {
  const statusIcon = tool.status === 'complete'
    ? '<span class="tool-status complete">✓</span>'
    : tool.status === 'running'
    ? '<span class="tool-status running">•</span>'
    : '<span class="tool-status pending">○</span>';

  const description = getToolDescription(tool);
  const result = tool.status === 'complete' ? getToolResultSummary(tool) : '';

  return `
    <div class="tool-item ${tool.status}">
      ${statusIcon}
      <div class="tool-item-content">
        <span class="tool-item-name">${escapeHtml(tool.name)}</span>
        <span class="tool-item-desc">${escapeHtml(description)}</span>
        ${result ? `<span class="tool-item-result">${escapeHtml(result)}</span>` : ''}
      </div>
    </div>
  `;
}

function renderTextBlock(text: string, isStreaming?: boolean): string {
  const streamingCursor = isStreaming ? '<span class="streaming-cursor"></span>' : '';

  return `
    <div class="content-block">
      <span class="status-indicator"></span>
      <div class="content-text">
        ${formatMessageContent(text)}${streamingCursor}
      </div>
    </div>
  `;
}

function renderToolBlock(tool: ToolUse, isExpanded: boolean): string {
  const statusClass = tool.status === 'complete' ? 'complete' : tool.status === 'running' ? 'running' : '';
  const expandedClass = isExpanded ? 'expanded' : '';

  // Get tool description/summary based on input
  const description = getToolDescription(tool);
  const resultSummary = tool.status === 'complete' ? getToolResultSummary(tool) : '';

  // Format input for display
  const inputDisplay = formatToolInput(tool);

  return `
    <div class="content-block">
      <span class="status-indicator ${statusClass}">${tool.status === 'running' ? '*' : ''}</span>
      <div class="tool-block">
        <div class="tool-header" data-tool-id="${escapeHtml(tool.id)}">
          <span class="tool-name">${escapeHtml(tool.name)}</span>
          <span class="tool-description">${escapeHtml(description)}</span>
        </div>
        ${resultSummary ? `<div class="tool-result">${escapeHtml(resultSummary)}</div>` : ''}
        <div class="tool-content ${expandedClass}">
          <div class="tool-input-block">
            <div class="tool-input-label">IN</div>
            <div class="tool-input-text">${escapeHtml(inputDisplay)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderWhirringIndicator(): string {
  return `
    <div class="content-block">
      <span class="status-indicator running">*</span>
      <div class="whirring-text">${getRandomPhrase()}</div>
    </div>
  `;
}

function getToolDescription(tool: ToolUse): string {
  const input = tool.input as Record<string, unknown>;

  switch (tool.name) {
    case 'Glob':
      return `pattern: "${input.pattern || ''}"`;
    case 'Grep':
      return `"${input.pattern || ''}"`;
    case 'Read':
      return truncatePath(String(input.file_path || ''));
    case 'Write':
      return truncatePath(String(input.file_path || ''));
    case 'Edit':
      return truncatePath(String(input.file_path || ''));
    case 'Bash':
      return truncateString(String(input.description || input.command || ''), 50);
    case 'Task':
      return truncateString(String(input.description || ''), 50);
    case 'WebFetch':
      return truncateString(String(input.url || ''), 50);
    case 'WebSearch':
      return `"${truncateString(String(input.query || ''), 40)}"`;
    default:
      return '';
  }
}

function getToolResultSummary(tool: ToolUse): string {
  if (!tool.result) return '';

  // Check type before any casting
  if (typeof tool.result === 'string') {
    const lines = tool.result.split('\n').filter((l: string) => l.trim());
    if (lines.length === 1) return truncateString(lines[0], 60);
    return `${lines.length} lines`;
  }

  if (Array.isArray(tool.result)) {
    return `Found ${tool.result.length} items`;
  }

  const result = tool.result as Record<string, unknown>;

  if (result.files && Array.isArray(result.files)) {
    return `Found ${result.files.length} files`;
  }

  if (result.content) {
    return 'Content retrieved';
  }

  return '';
}

function formatToolInput(tool: ToolUse): string {
  const input = tool.input as Record<string, unknown>;

  switch (tool.name) {
    case 'Bash':
      return String(input.command || '');
    case 'Read':
    case 'Write':
    case 'Edit':
      return String(input.file_path || '');
    case 'Glob':
      return String(input.pattern || '');
    case 'Grep':
      return `${input.pattern || ''} in ${input.path || '.'}`;
    case 'Task':
      return String(input.prompt || input.description || '');
    case 'WebFetch':
      return String(input.url || '');
    case 'WebSearch':
      return String(input.query || '');
    default:
      return JSON.stringify(input, null, 2);
  }
}

function truncatePath(path: string): string {
  if (path.length <= 40) return path;
  const parts = path.split('/');
  if (parts.length <= 2) return path.slice(-40);
  return `.../${parts.slice(-2).join('/')}`;
}

function truncateString(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

function formatTime(date: Date): string {
  return new Date(date).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function formatMessageContent(content: string): string {
  let formatted = escapeHtml(content);

  // Code blocks with language label and copy button
  formatted = formatted.replace(
    /```(\w*)\n?([\s\S]*?)```/g,
    (_, lang, code) => {
      const langLabel = lang ? `<span class="code-lang">${lang}</span>` : '';
      const codeId = `code-${Math.random().toString(36).substr(2, 9)}`;
      return `<div class="code-block">
        <div class="code-header">
          ${langLabel}
          <button class="copy-code-btn" data-code-id="${codeId}" aria-label="Copy code">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
          </button>
        </div>
        <pre><code id="${codeId}">${code.trim()}</code></pre>
      </div>`;
    }
  );

  // Markdown tables
  formatted = formatted.replace(
    /(\|.+\|[\r\n]+\|[-:\s|]+\|[\r\n]+(?:\|.+\|[\r\n]*)+)/g,
    (tableMatch) => {
      const rows = tableMatch.trim().split('\n').filter(r => r.trim());
      if (rows.length < 2) return tableMatch;

      const headerRow = rows[0];
      const dataRows = rows.slice(2); // Skip header and separator

      const parseRow = (row: string) =>
        row.split('|').slice(1, -1).map(cell => cell.trim());

      const headers = parseRow(headerRow);
      const headerHtml = headers.map(h => `<th>${h}</th>`).join('');

      const bodyHtml = dataRows.map(row => {
        const cells = parseRow(row);
        return `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
      }).join('');

      return `<div class="md-table-wrapper"><table class="md-table"><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`;
    }
  );

  // Inline code
  formatted = formatted.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');

  // Headers (h1-h3)
  formatted = formatted.replace(/^### (.+)$/gm, '<h4 class="md-h4">$1</h4>');
  formatted = formatted.replace(/^## (.+)$/gm, '<h3 class="md-h3">$1</h3>');
  formatted = formatted.replace(/^# (.+)$/gm, '<h2 class="md-h2">$1</h2>');

  // Bold
  formatted = formatted.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic
  formatted = formatted.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Strikethrough
  formatted = formatted.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Unordered lists
  formatted = formatted.replace(/^[\-\*] (.+)$/gm, '<li>$1</li>');
  formatted = formatted.replace(/(<li>.*<\/li>\n?)+/g, '<ul class="md-list">$&</ul>');

  // Ordered lists
  formatted = formatted.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

  // Blockquotes
  formatted = formatted.replace(/^&gt; (.+)$/gm, '<blockquote class="md-quote">$1</blockquote>');

  // Horizontal rules
  formatted = formatted.replace(/^---$/gm, '<hr class="md-hr">');

  // Links [text](url)
  formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="md-link" target="_blank" rel="noopener">$1</a>');

  // Line breaks - convert double newlines to paragraph breaks
  formatted = formatted.replace(/\n\n/g, '</p><p>');
  formatted = `<p>${formatted}</p>`;

  // Clean up empty paragraphs
  formatted = formatted.replace(/<p><\/p>/g, '');
  formatted = formatted.replace(/<p>(\s*<(?:div|ul|ol|blockquote|h[2-4]|hr|table))/g, '$1');
  formatted = formatted.replace(/(<\/(?:div|ul|ol|blockquote|h[2-4]|table)>)\s*<\/p>/g, '$1');

  return formatted;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
