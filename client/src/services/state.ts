import type { SessionInfo, ServerMessage } from '@pwa-mirror/shared';

// localStorage keys
const STORAGE_KEY_PREFIX = 'pwa-mirror-chat-';
const STORAGE_INDEX_KEY = 'pwa-mirror-sessions';

// Fallback UUID generator for mobile browsers that don't support crypto.randomUUID
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback using crypto.getRandomValues (more widely supported)
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
    (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16)
  );
}

export type AppScreen = 'login' | 'sessions' | 'chat';

export interface ToolUse {
  id: string;
  name: string;
  input: unknown;
  status: 'pending' | 'running' | 'complete' | 'error';
  result?: unknown;
}

export interface MessageAttachment {
  id: string;
  type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  filename: string;
  data: string; // base64
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: MessageAttachment[];
  toolUse?: ToolUse[];
  timestamp: Date;
  isStreaming?: boolean;
}

export interface AppState {
  screen: AppScreen;
  isConnected: boolean;
  isAuthenticated: boolean;
  sessions: SessionInfo[];
  currentSessionId: string | null;
  currentWorkingDir: string | null;
  messages: Message[];
  projectDirs: string[];
  isLoading: boolean;
  loadingSessions: Set<string>; // Track which sessions have active requests
  error: string | null;
  expandedToolIds: Set<string>;
}

type StateListener = (state: AppState) => void;

// Storage helpers for chat persistence
interface StoredToolUse {
  id: string;
  name: string;
  input: unknown;
  status: 'pending' | 'running' | 'complete' | 'error';
  result?: unknown;
}

interface StoredAttachment {
  id: string;
  type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  filename: string;
  data: string;
}

interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: StoredAttachment[];
  toolUse?: StoredToolUse[];
  timestamp: string; // ISO string for JSON serialization
}

interface StoredSession {
  sessionId: string;
  workingDir: string;
  lastActivity: string;
}

function saveMessagesToStorage(sessionId: string, messages: Message[]): void {
  try {
    const storedMessages: StoredMessage[] = messages.map(m => ({
      ...m,
      timestamp: m.timestamp instanceof Date ? m.timestamp.toISOString() : m.timestamp,
      isStreaming: undefined, // Don't persist streaming state
    }));
    localStorage.setItem(STORAGE_KEY_PREFIX + sessionId, JSON.stringify(storedMessages));
  } catch (e) {
    console.warn('[Storage] Failed to save messages:', e);
  }
}

function loadMessagesFromStorage(sessionId: string): Message[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY_PREFIX + sessionId);
    if (!stored) return [];
    const parsed: StoredMessage[] = JSON.parse(stored);
    return parsed.map(m => ({
      ...m,
      timestamp: new Date(m.timestamp),
      isStreaming: false,
    }));
  } catch (e) {
    console.warn('[Storage] Failed to load messages:', e);
    return [];
  }
}

function updateSessionIndex(sessionId: string, workingDir: string): void {
  try {
    const index = getSessionIndex();
    const existing = index.findIndex(s => s.sessionId === sessionId);
    const entry: StoredSession = {
      sessionId,
      workingDir,
      lastActivity: new Date().toISOString(),
    };
    if (existing >= 0) {
      index[existing] = entry;
    } else {
      index.push(entry);
    }
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index));
  } catch (e) {
    console.warn('[Storage] Failed to update session index:', e);
  }
}

function getSessionIndex(): StoredSession[] {
  try {
    const stored = localStorage.getItem(STORAGE_INDEX_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

export function clearAllSessionsFromStorage(): void {
  try {
    // Get all session IDs first
    const index = getSessionIndex();
    // Remove each session's messages
    for (const session of index) {
      localStorage.removeItem(STORAGE_KEY_PREFIX + session.sessionId);
    }
    // Remove the session index
    localStorage.removeItem(STORAGE_INDEX_KEY);
  } catch (e) {
    console.warn('[Storage] Failed to clear sessions:', e);
  }
}

class StateManager {
  private state: AppState = {
    screen: 'login',
    isConnected: false,
    isAuthenticated: false,
    sessions: [],
    currentSessionId: null,
    currentWorkingDir: null,
    messages: [],
    projectDirs: [],
    isLoading: false,
    loadingSessions: new Set(),
    error: null,
    expandedToolIds: new Set(),
  };

  private listeners: Set<StateListener> = new Set();

  // In-memory buffer for background sessions' streaming messages
  private backgroundMessages: Map<string, Message[]> = new Map();

  public getState(): AppState {
    return this.state;
  }

  public setState(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    this.notifyListeners();
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  public addMessage(message: Message): void {
    const messages = [...this.state.messages, message];
    this.setState({ messages });
    this.persistMessages(messages);
  }

  public updateLastMessage(update: Partial<Message>): void {
    const messages = [...this.state.messages];
    if (messages.length > 0) {
      messages[messages.length - 1] = { ...messages[messages.length - 1], ...update };
      this.setState({ messages });
      this.persistMessages(messages);
    }
  }

  public appendToLastMessage(text: string): void {
    const messages = [...this.state.messages];
    if (messages.length > 0) {
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { ...last, content: last.content + text };
      this.setState({ messages });
      // Don't persist on every delta - too frequent. Will persist on message complete.
    }
  }

  public toggleToolExpanded(toolId: string): void {
    const expanded = new Set(this.state.expandedToolIds);
    if (expanded.has(toolId)) {
      expanded.delete(toolId);
    } else {
      expanded.add(toolId);
    }
    this.setState({ expandedToolIds: expanded });
  }

  public addToolUseToLastMessage(toolUse: ToolUse): void {
    const messages = [...this.state.messages];
    if (messages.length > 0) {
      const last = messages[messages.length - 1];
      const existingTools = last.toolUse || [];
      messages[messages.length - 1] = {
        ...last,
        toolUse: [...existingTools, toolUse],
      };
      this.setState({ messages });
    }
  }

  public updateToolUseStatus(toolUseId: string, status: ToolUse['status'], result?: unknown): void {
    const messages = [...this.state.messages];
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.toolUse) {
        const toolIdx = msg.toolUse.findIndex(t => t.id === toolUseId);
        if (toolIdx >= 0) {
          const updatedTools = [...msg.toolUse];
          updatedTools[toolIdx] = { ...updatedTools[toolIdx], status, result };
          messages[i] = { ...msg, toolUse: updatedTools };
          this.setState({ messages });
          return;
        }
      }
    }
  }

  private persistMessages(messages: Message[]): void {
    if (this.state.currentSessionId) {
      saveMessagesToStorage(this.state.currentSessionId, messages);
    }
  }

  // Mark a session as loading (has active request)
  public setSessionLoading(sessionId: string, loading: boolean): void {
    const loadingSessions = new Set(this.state.loadingSessions);
    if (loading) {
      loadingSessions.add(sessionId);
    } else {
      loadingSessions.delete(sessionId);
    }
    // Also update isLoading if this is the current session
    const isLoading = sessionId === this.state.currentSessionId ? loading : this.state.isLoading;
    this.setState({ loadingSessions, isLoading });
  }

  // Get or initialize background messages for a session
  private getBackgroundMessages(sessionId: string): Message[] {
    if (!this.backgroundMessages.has(sessionId)) {
      // Load from storage as base
      this.backgroundMessages.set(sessionId, loadMessagesFromStorage(sessionId));
    }
    return this.backgroundMessages.get(sessionId)!;
  }

  // Save background messages to storage and clear buffer
  private finalizeBackgroundSession(sessionId: string): void {
    const messages = this.backgroundMessages.get(sessionId);
    if (messages) {
      // Mark any streaming messages as complete
      const finalMessages = messages.map(m => ({ ...m, isStreaming: false }));
      saveMessagesToStorage(sessionId, finalMessages);
      this.backgroundMessages.delete(sessionId);
    }
    this.setSessionLoading(sessionId, false);
  }

  // Process streaming message for background session
  private processBackgroundStream(sessionId: string, streamData: { type: string; message?: { content?: Array<{ type: string; text?: string; name?: string; input?: unknown; id?: string }> }; delta?: { text?: string } }): void {
    const messages = this.getBackgroundMessages(sessionId);

    if (streamData.type === 'assistant' && streamData.message?.content) {
      const content = streamData.message.content;
      let textContent = '';
      const toolUses: ToolUse[] = [];

      for (const block of content) {
        if (block.type === 'text' && block.text) {
          textContent += block.text;
        } else if (block.type === 'tool_use' && block.name) {
          toolUses.push({
            id: block.id || generateUUID(),
            name: block.name,
            input: block.input,
            status: 'running',
          });
        }
      }

      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.role === 'assistant' && lastMsg.isStreaming) {
        const existingToolIds = new Set((lastMsg.toolUse || []).map(t => t.id));
        const newTools = toolUses.filter(t => !existingToolIds.has(t.id));
        messages[messages.length - 1] = {
          ...lastMsg,
          content: textContent || lastMsg.content,
          toolUse: [...(lastMsg.toolUse || []), ...newTools],
        };
      } else {
        messages.push({
          id: generateUUID(),
          role: 'assistant',
          content: textContent,
          toolUse: toolUses.length > 0 ? toolUses : undefined,
          timestamp: new Date(),
          isStreaming: true,
        });
      }
    } else if (streamData.type === 'content_block_delta' && streamData.delta?.text) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.role === 'assistant' && lastMsg.isStreaming) {
        messages[messages.length - 1] = {
          ...lastMsg,
          content: lastMsg.content + streamData.delta.text,
        };
      } else {
        messages.push({
          id: generateUUID(),
          role: 'assistant',
          content: streamData.delta.text,
          timestamp: new Date(),
          isStreaming: true,
        });
      }
    }
  }

  // Process tool use for background session
  private processBackgroundToolUse(sessionId: string, toolData: { toolName: string; toolInput: unknown; toolUseId: string }): void {
    const messages = this.getBackgroundMessages(sessionId);
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === 'assistant') {
      const existingTool = (lastMsg.toolUse || []).find(t => t.id === toolData.toolUseId);
      if (!existingTool) {
        messages[messages.length - 1] = {
          ...lastMsg,
          toolUse: [...(lastMsg.toolUse || []), {
            id: toolData.toolUseId,
            name: toolData.toolName,
            input: toolData.toolInput,
            status: 'running',
          }],
        };
      }
    }
  }

  // Process tool result for background session
  private processBackgroundToolResult(sessionId: string, resultData: { toolUseId: string; result: unknown }): void {
    const messages = this.getBackgroundMessages(sessionId);
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.toolUse) {
        const toolIdx = msg.toolUse.findIndex(t => t.id === resultData.toolUseId);
        if (toolIdx >= 0) {
          const updatedTools = [...msg.toolUse];
          updatedTools[toolIdx] = { ...updatedTools[toolIdx], status: 'complete', result: resultData.result };
          messages[i] = { ...msg, toolUse: updatedTools };
          return;
        }
      }
    }
  }

  public handleServerMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'auth_result':
        if (message.success) {
          this.setState({
            isAuthenticated: true,
            screen: 'sessions',
            error: null,
          });
        } else {
          this.setState({
            isAuthenticated: false,
            error: message.error || 'Authentication failed',
          });
        }
        break;

      case 'session_list_result':
        this.setState({ sessions: message.sessions, isLoading: false });
        break;

      case 'session_created':
      case 'session_connected':
        // Check if we have in-progress background messages for this session
        let sessionMessages: Message[];
        if (this.backgroundMessages.has(message.sessionId)) {
          // Use in-progress background messages
          sessionMessages = this.backgroundMessages.get(message.sessionId)!;
          this.backgroundMessages.delete(message.sessionId);
        } else {
          // Load from storage
          sessionMessages = loadMessagesFromStorage(message.sessionId);
        }
        // Check if this session is still loading
        const wasLoading = this.state.loadingSessions.has(message.sessionId);
        this.setState({
          currentSessionId: message.sessionId,
          currentWorkingDir: message.workingDirectory,
          screen: 'chat',
          messages: sessionMessages,
          isLoading: wasLoading,
        });
        // Update session index for tracking
        updateSessionIndex(message.sessionId, message.workingDirectory);
        break;

      case 'project_dirs_result':
        this.setState({ projectDirs: message.directories });
        break;

      case 'project_created':
        // Add new project to the list
        const updatedDirs = [...this.state.projectDirs];
        if (!updatedDirs.includes(message.path)) {
          updatedDirs.push(message.path);
        }
        this.setState({ projectDirs: updatedDirs });
        // Session creation is handled in main.ts
        break;

      case 'claude_assistant':
        // Legacy handler - assistant messages now come via claude_stream
        // Keep for backwards compatibility but don't duplicate
        break;

      case 'claude_stream':
        // Handle streaming content from Claude
        const streamData = message.data as { type: string; message?: { content?: Array<{ type: string; text?: string; name?: string; input?: unknown; id?: string }> }; delta?: { text?: string } };

        // Process for background session if not current
        if (message.sessionId !== this.state.currentSessionId) {
          this.processBackgroundStream(message.sessionId, streamData);
          break;
        }

        // Handle assistant message with content
        if (streamData.type === 'assistant' && streamData.message?.content) {
          const content = streamData.message.content;
          let textContent = '';
          const toolUses: ToolUse[] = [];

          for (const block of content) {
            if (block.type === 'text' && block.text) {
              textContent += block.text;
            } else if (block.type === 'tool_use' && block.name) {
              toolUses.push({
                id: block.id || generateUUID(),
                name: block.name,
                input: block.input,
                status: 'running',
              });
            }
          }

          const lastMsg = this.state.messages[this.state.messages.length - 1];
          if (lastMsg && lastMsg.role === 'assistant') {
            // Update existing - merge tool uses avoiding duplicates
            const existingToolIds = new Set((lastMsg.toolUse || []).map(t => t.id));
            const newTools = toolUses.filter(t => !existingToolIds.has(t.id));
            this.updateLastMessage({
              content: textContent || lastMsg.content,
              toolUse: [...(lastMsg.toolUse || []), ...newTools],
            });
          } else {
            // New assistant message
            this.addMessage({
              id: generateUUID(),
              role: 'assistant',
              content: textContent,
              toolUse: toolUses.length > 0 ? toolUses : undefined,
              timestamp: new Date(),
              isStreaming: true,
            });
          }
        }
        // Handle content_block_delta for streaming text
        else if (streamData.type === 'content_block_delta' && streamData.delta?.text) {
          const lastMsg = this.state.messages[this.state.messages.length - 1];
          if (lastMsg && lastMsg.role === 'assistant' && lastMsg.isStreaming) {
            this.appendToLastMessage(streamData.delta.text);
          } else {
            this.addMessage({
              id: generateUUID(),
              role: 'assistant',
              content: streamData.delta.text,
              timestamp: new Date(),
              isStreaming: true,
            });
          }
        }
        break;

      case 'claude_tool_use':
        // Tool use started - add with running status if not already tracked
        const toolData = message.data as { toolName: string; toolInput: unknown; toolUseId: string };

        // Process for background session if not current
        if (message.sessionId !== this.state.currentSessionId) {
          this.processBackgroundToolUse(message.sessionId, toolData);
          break;
        }
        const lastMsgForTool = this.state.messages[this.state.messages.length - 1];
        if (lastMsgForTool && lastMsgForTool.role === 'assistant') {
          const existingTool = (lastMsgForTool.toolUse || []).find(t => t.id === toolData.toolUseId);
          if (!existingTool) {
            this.addToolUseToLastMessage({
              id: toolData.toolUseId,
              name: toolData.toolName,
              input: toolData.toolInput,
              status: 'running',
            });
          }
        }
        break;

      case 'claude_tool_result':
        // Tool completed - update status
        const resultData = message.data as { toolUseId: string; result: unknown };

        // Process for background session if not current
        if (message.sessionId !== this.state.currentSessionId) {
          this.processBackgroundToolResult(message.sessionId, resultData);
          break;
        }
        this.updateToolUseStatus(resultData.toolUseId, 'complete', resultData.result);
        break;

      case 'claude_result':
        // Finalize background session if not current
        if (message.sessionId !== this.state.currentSessionId) {
          this.finalizeBackgroundSession(message.sessionId);
          break;
        }
        // Mark streaming as complete and persist final state
        this.updateLastMessage({ isStreaming: false });
        this.setSessionLoading(message.sessionId, false);
        // Ensure final message state is persisted
        this.persistMessages(this.state.messages);
        break;

      case 'claude_error':
        // Handle background session error
        if (message.sessionId !== this.state.currentSessionId) {
          this.finalizeBackgroundSession(message.sessionId);
          break;
        }
        this.setState({
          error: message.error,
        });
        this.setSessionLoading(message.sessionId, false);
        break;

      case 'session_ended':
        if (message.sessionId === this.state.currentSessionId) {
          // Optionally go back to sessions or show notification
        }
        break;

      case 'session_canceled':
        if (message.sessionId !== this.state.currentSessionId) {
          // Finalize background session
          this.finalizeBackgroundSession(message.sessionId);
          break;
        }
        // Mark streaming as complete and stop loading
        this.updateLastMessage({ isStreaming: false });
        this.setSessionLoading(message.sessionId, false);
        this.persistMessages(this.state.messages);
        break;

      case 'sessions_cleared':
        // Sessions have been cleared on the server
        this.setState({ sessions: [], isLoading: false });
        break;

      case 'error':
        this.setState({ error: message.error, isLoading: false });
        break;
    }
  }
}

export const appState = new StateManager();
