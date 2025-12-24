import type { AppState } from '../services/state.js';

export function renderSessions(state: AppState): string {
  const activeSessions = state.sessions.filter(s => s.isActive);
  const recentSessions = state.sessions.filter(s => !s.isActive);

  return `
    <div class="sessions-screen">
      <header class="sessions-header">
        <div class="sessions-header-top">
          <h1>Sessions</h1>
          <div class="sessions-header-actions">
            <button class="clear-sessions-btn" id="clear-sessions-btn" aria-label="Clear stored sessions">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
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
              <svg class="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
              </svg>
            </button>
          </div>
        </div>
        <p>Select or create a Claude Code session</p>
      </header>

      <div class="sessions-content">
        <!-- New Session Button -->
        <div class="sessions-section">
          <div class="new-session-card" id="new-session-btn">
            <span class="new-session-icon">+</span>
            <span>New Session</span>
          </div>
        </div>

        ${activeSessions.length > 0 ? `
          <div class="sessions-section">
            <h2 class="sessions-section-title">Active Sessions</h2>
            ${activeSessions.map(session => renderSessionCard(session, true, state.loadingSessions.has(session.id))).join('')}
          </div>
        ` : ''}

        ${recentSessions.length > 0 ? `
          <div class="sessions-section">
            <h2 class="sessions-section-title">Recent Sessions</h2>
            ${recentSessions.map(session => renderSessionCard(session, false, state.loadingSessions.has(session.id))).join('')}
          </div>
        ` : ''}

        ${state.sessions.length === 0 ? `
          <div class="empty-state">
            <div class="empty-state-icon">⌘</div>
            <p class="empty-state-text">
              No sessions yet. Create a new session to start controlling Claude Code remotely.
            </p>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderSessionCard(session: { id: string; workingDirectory: string; lastActivity: string; isActive: boolean }, isActive: boolean, isLoading: boolean): string {
  const dirName = session.workingDirectory.split('/').pop() || session.workingDirectory;
  const timeAgo = getTimeAgo(new Date(session.lastActivity));

  return `
    <div class="session-card ${isLoading ? 'loading' : ''}" data-session-id="${session.id}">
      <div class="session-card-header">
        <div class="session-card-path">${escapeHtml(dirName)}</div>
        ${isLoading ? `
          <div class="session-loading-indicator">
            <span class="loading-dot"></span>
            <span class="loading-dot"></span>
            <span class="loading-dot"></span>
          </div>
        ` : ''}
      </div>
      <div class="session-card-meta">
        <span class="session-card-status ${isActive ? 'active' : ''} ${isLoading ? 'running' : ''}">
          ${isLoading ? 'Running' : (isActive ? 'Active' : 'Inactive')}
        </span>
        <span>${timeAgo}</span>
      </div>
    </div>
  `;
}

function getTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
