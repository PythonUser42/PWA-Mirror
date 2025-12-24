import type { AppState } from '../services/state.js';

export function renderLogin(state: AppState): string {
  return `
    <div class="login-screen">
      <button class="theme-toggle login-theme-toggle" id="theme-toggle" aria-label="Toggle theme">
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
      <div class="login-logo">
        <h1>PWA-Mirror</h1>
        <p>Remote Claude Code Control</p>
      </div>

      <form class="login-form" id="login-form">
        <div class="login-input-group">
          <input
            type="password"
            id="password-input"
            class="login-input"
            placeholder="Enter password"
            autocomplete="current-password"
            autofocus
            ${state.isLoading ? 'disabled' : ''}
          />
        </div>

        <button
          type="submit"
          class="login-button"
          ${state.isLoading ? 'disabled' : ''}
        >
          ${state.isLoading ? 'Authenticating...' : 'Connect'}
        </button>

        ${state.error ? `
          <div class="login-error">
            ${escapeHtml(state.error)}
          </div>
        ` : ''}
      </form>
    </div>
  `;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
