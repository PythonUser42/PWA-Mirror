import { ClaudeSession, SessionOptions } from './session.js';
import { v4 as uuidv4 } from 'uuid';
import type { SessionInfo } from '@pwa-mirror/shared';

// Session expiration time in milliseconds (1 hour)
const SESSION_EXPIRY_MS = 60 * 60 * 1000;
// Cleanup interval (every 5 minutes)
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

export class ClaudeManager {
  private sessions: Map<string, ClaudeSession> = new Map();
  private claudePath: string;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(claudePath: string = 'claude') {
    this.claudePath = claudePath;
    this.startCleanupInterval();
  }

  private startCleanupInterval(): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanupStaleSessions();
    }, CLEANUP_INTERVAL_MS);
  }

  private cleanupStaleSessions(): void {
    const now = Date.now();
    const sessionsToRemove: string[] = [];

    for (const [id, session] of this.sessions) {
      const inactiveTime = now - session.lastActivity.getTime();
      if (inactiveTime > SESSION_EXPIRY_MS && !session.isActive) {
        sessionsToRemove.push(id);
      }
    }

    for (const id of sessionsToRemove) {
      const session = this.sessions.get(id);
      if (session) {
        session.terminate();
        this.sessions.delete(id);
      }
    }
  }

  public createSession(workingDirectory: string, options?: SessionOptions): ClaudeSession {
    const id = uuidv4();
    const session = new ClaudeSession(id, workingDirectory, {
      ...options,
      claudePath: this.claudePath,
    });

    this.sessions.set(id, session);

    // Clean up when session closes
    session.on('close', () => {
      // Keep session in map for potential resume, but mark as inactive
    });

    return session;
  }

  public getSession(id: string): ClaudeSession | undefined {
    return this.sessions.get(id);
  }

  public listSessions(): SessionInfo[] {
    const sessions: SessionInfo[] = [];

    for (const [id, session] of this.sessions) {
      sessions.push({
        id,
        workingDirectory: session.workingDirectory,
        createdAt: session.createdAt.toISOString(),
        lastActivity: session.lastActivity.toISOString(),
        isActive: session.isActive,
        skipPermissions: session.skipPermissions,
      });
    }

    // Sort by last activity, most recent first
    sessions.sort((a, b) =>
      new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime()
    );

    return sessions;
  }

  public terminateSession(id: string): boolean {
    const session = this.sessions.get(id);
    if (session) {
      session.terminate();
      this.sessions.delete(id);
      return true;
    }
    return false;
  }

  public terminateAll(): void {
    for (const session of this.sessions.values()) {
      session.terminate();
    }
    this.sessions.clear();
  }

  public shutdown(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.terminateAll();
  }
}
