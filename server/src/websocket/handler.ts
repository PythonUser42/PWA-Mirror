import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage, Server } from 'http';
import { mkdir } from 'fs/promises';
import path from 'path';
import { verifyPassword, generateToken, verifyToken } from '../auth.js';
import { ClaudeManager } from '../claude/manager.js';
import { ClaudeSession } from '../claude/session.js';
import { config } from '../config.js';
import type {
  ClientMessage,
  ServerMessage,
  ClaudeEvent,
  ImageAttachment,
} from '@pwa-mirror/shared';

interface AuthenticatedWebSocket extends WebSocket {
  isAuthenticated: boolean;
  token?: string;
  currentSessionId?: string;
}

export class WebSocketHandler {
  private wss: WebSocketServer;
  private claudeManager: ClaudeManager;

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.claudeManager = new ClaudeManager(config.claudePath);

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws as AuthenticatedWebSocket, req);
    });
  }

  private handleConnection(ws: AuthenticatedWebSocket, _req: IncomingMessage): void {
    ws.isAuthenticated = false;

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString()) as ClientMessage;
        this.handleMessage(ws, message);
      } catch {
        this.send(ws, { type: 'error', error: 'Invalid JSON message' });
      }
    });

    ws.on('error', (err) => {
      console.error('[WS] Error:', err);
    });
  }

  private handleMessage(ws: AuthenticatedWebSocket, message: ClientMessage): void {
    // Auth messages are always allowed
    if (message.type === 'auth') {
      this.handleAuth(ws, message.password);
      return;
    }

    // All other messages require authentication
    if (!ws.isAuthenticated) {
      this.send(ws, { type: 'error', error: 'Not authenticated' });
      return;
    }

    switch (message.type) {
      case 'session_list':
        this.handleSessionList(ws);
        break;
      case 'session_create':
        this.handleSessionCreate(ws, message.workingDirectory, message.skipPermissions);
        break;
      case 'session_connect':
        this.handleSessionConnect(ws, message.sessionId);
        break;
      case 'session_resume':
        this.handleSessionResume(ws, message.sessionId);
        break;
      case 'user_message':
        this.handleUserMessage(ws, message.sessionId, message.content, message.attachments);
        break;
      case 'session_cancel':
        this.handleSessionCancel(ws, message.sessionId);
        break;
      case 'session_terminate':
        this.handleSessionTerminate(ws, message.sessionId);
        break;
      case 'get_project_dirs':
        this.handleGetProjectDirs(ws);
        break;
      case 'create_project':
        this.handleCreateProject(ws, message.name, message.parentDir);
        break;
      case 'sessions_clear':
        this.handleSessionsClear(ws);
        break;
      default:
        this.send(ws, { type: 'error', error: 'Unknown message type' });
    }
  }

  private handleAuth(ws: AuthenticatedWebSocket, password: string): void {
    // Check if it's a token
    if (verifyToken(password)) {
      ws.isAuthenticated = true;
      ws.token = password;
      this.send(ws, { type: 'auth_result', success: true, token: password });
      return;
    }

    // Check password
    if (verifyPassword(password)) {
      ws.isAuthenticated = true;
      const token = generateToken();
      ws.token = token;
      this.send(ws, { type: 'auth_result', success: true, token });
    } else {
      this.send(ws, { type: 'auth_result', success: false, error: 'Invalid password' });
    }
  }

  private handleSessionList(ws: AuthenticatedWebSocket): void {
    const sessions = this.claudeManager.listSessions();
    this.send(ws, { type: 'session_list_result', sessions });
  }

  private handleSessionCreate(ws: AuthenticatedWebSocket, workingDirectory: string, skipPermissions?: boolean): void {
    const session = this.claudeManager.createSession(workingDirectory, { skipPermissions });
    ws.currentSessionId = session.id;

    this.bindSessionEvents(ws, session);

    this.send(ws, {
      type: 'session_created',
      sessionId: session.id,
      workingDirectory: session.workingDirectory,
      skipPermissions: session.skipPermissions,
    });
  }

  private handleSessionConnect(ws: AuthenticatedWebSocket, sessionId: string): void {
    const session = this.claudeManager.getSession(sessionId);
    if (!session) {
      this.send(ws, { type: 'error', error: 'Session not found' });
      return;
    }

    ws.currentSessionId = sessionId;
    this.bindSessionEvents(ws, session);

    this.send(ws, {
      type: 'session_connected',
      sessionId: session.id,
      workingDirectory: session.workingDirectory,
    });
  }

  private handleSessionResume(ws: AuthenticatedWebSocket, sessionId: string): void {
    // Same as connect for now - the actual resume logic is in ClaudeSession
    this.handleSessionConnect(ws, sessionId);
  }

  private handleUserMessage(ws: AuthenticatedWebSocket, sessionId: string, content: string, attachments?: ImageAttachment[]): void {
    const session = this.claudeManager.getSession(sessionId);
    if (!session) {
      this.send(ws, { type: 'error', error: 'Session not found' });
      return;
    }

    // Bind events if not already bound
    if (ws.currentSessionId !== sessionId) {
      ws.currentSessionId = sessionId;
      this.bindSessionEvents(ws, session);
    }

    session.sendMessage(content, attachments).catch((err) => {
      this.send(ws, { type: 'claude_error', sessionId, error: err.message });
    });
  }

  private handleSessionCancel(ws: AuthenticatedWebSocket, sessionId: string): void {
    const session = this.claudeManager.getSession(sessionId);
    if (!session) {
      this.send(ws, { type: 'error', error: 'Session not found' });
      return;
    }

    const canceled = session.cancel();
    if (canceled) {
      this.send(ws, { type: 'session_canceled', sessionId });
    } else {
      // No active process to cancel
      this.send(ws, { type: 'session_canceled', sessionId });
    }
  }

  private handleSessionTerminate(ws: AuthenticatedWebSocket, sessionId: string): void {
    const terminated = this.claudeManager.terminateSession(sessionId);
    if (terminated) {
      this.send(ws, { type: 'session_ended', sessionId, reason: 'terminated' });
    } else {
      this.send(ws, { type: 'error', error: 'Session not found' });
    }
  }

  private handleGetProjectDirs(ws: AuthenticatedWebSocket): void {
    this.send(ws, { type: 'project_dirs_result', directories: config.projectDirs });
  }

  private async handleCreateProject(ws: AuthenticatedWebSocket, name: string, parentDir?: string): Promise<void> {
    // Sanitize project name - only allow alphanumeric, hyphens, underscores
    const sanitizedName = name.replace(/[^a-zA-Z0-9-_]/g, '-').replace(/-+/g, '-');
    if (!sanitizedName || sanitizedName.length === 0) {
      this.send(ws, { type: 'error', error: 'Invalid project name' });
      return;
    }

    // Determine parent directory - use provided or first configured projectDir's parent
    let baseDir: string;
    if (parentDir) {
      baseDir = parentDir;
    } else if (config.projectDirs.length > 0) {
      // Use the parent of the first configured project dir
      baseDir = path.dirname(config.projectDirs[0]);
    } else {
      this.send(ws, { type: 'error', error: 'No base directory configured' });
      return;
    }

    const projectPath = path.join(baseDir, sanitizedName);

    try {
      await mkdir(projectPath, { recursive: true });

      // Add to projectDirs list for this session
      if (!config.projectDirs.includes(projectPath)) {
        config.projectDirs.push(projectPath);
      }

      this.send(ws, { type: 'project_created', path: projectPath, name: sanitizedName });
    } catch (err) {
      console.error('[WS] Failed to create project directory:', err);
      this.send(ws, { type: 'error', error: `Failed to create project: ${(err as Error).message}` });
    }
  }

  private handleSessionsClear(ws: AuthenticatedWebSocket): void {
    this.claudeManager.terminateAll();
    this.send(ws, { type: 'sessions_cleared' });
    // Send empty session list
    this.send(ws, { type: 'session_list_result', sessions: [] });
  }

  private bindSessionEvents(ws: AuthenticatedWebSocket, session: ClaudeSession): void {
    const sessionId = session.id;

    // Remove old listeners to prevent duplicates
    session.removeAllListeners();

    session.on('init', (data) => {
      this.send(ws, { type: 'claude_init', sessionId, data });
    });

    session.on('stream', (data: ClaudeEvent) => {
      this.send(ws, { type: 'claude_stream', sessionId, data: { ...data, type: data.type } as { type: string; [key: string]: unknown } });
    });

    session.on('assistant', (data) => {
      this.send(ws, { type: 'claude_assistant', sessionId, data });
    });

    session.on('toolUse', (data) => {
      this.send(ws, { type: 'claude_tool_use', sessionId, data });
    });

    session.on('toolResult', (data) => {
      this.send(ws, { type: 'claude_tool_result', sessionId, data });
    });

    session.on('result', (data) => {
      this.send(ws, { type: 'claude_result', sessionId, data });
    });

    session.on('error', (error) => {
      this.send(ws, { type: 'claude_error', sessionId, error });
    });

    session.on('close', (code) => {
      this.send(ws, { type: 'session_ended', sessionId, reason: `Process exited with code ${code}` });
    });
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  public shutdown(): void {
    this.claudeManager.terminateAll();
    this.wss.close();
  }
}
