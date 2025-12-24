// ============================================
// Client -> Server Messages
// ============================================

export interface AuthMessage {
  type: 'auth';
  password: string;
}

export interface SessionListMessage {
  type: 'session_list';
}

export interface SessionCreateMessage {
  type: 'session_create';
  workingDirectory: string;
  skipPermissions?: boolean;
}

export interface SessionResumeMessage {
  type: 'session_resume';
  sessionId: string;
}

export interface SessionConnectMessage {
  type: 'session_connect';
  sessionId: string;
}

export interface ImageAttachment {
  id: string;
  type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  filename: string;
  data: string; // base64
}

export interface UserMessageMessage {
  type: 'user_message';
  sessionId: string;
  content: string;
  attachments?: ImageAttachment[];
}

export interface SessionTerminateMessage {
  type: 'session_terminate';
  sessionId: string;
}

export interface SessionCancelMessage {
  type: 'session_cancel';
  sessionId: string;
}

export interface GetProjectDirsMessage {
  type: 'get_project_dirs';
}

export interface CreateProjectMessage {
  type: 'create_project';
  name: string;
  parentDir?: string; // Optional - uses first projectDir if not specified
}

export interface SessionsClearMessage {
  type: 'sessions_clear';
}

export type ClientMessage =
  | AuthMessage
  | SessionListMessage
  | SessionCreateMessage
  | SessionResumeMessage
  | SessionConnectMessage
  | UserMessageMessage
  | SessionTerminateMessage
  | SessionCancelMessage
  | GetProjectDirsMessage
  | CreateProjectMessage
  | SessionsClearMessage;

// ============================================
// Server -> Client Messages
// ============================================

export interface AuthResultMessage {
  type: 'auth_result';
  success: boolean;
  token?: string;
  error?: string;
}

export interface SessionInfo {
  id: string;
  workingDirectory: string;
  createdAt: string;
  lastActivity: string;
  isActive: boolean;
  skipPermissions?: boolean;
}

export interface SessionListResultMessage {
  type: 'session_list_result';
  sessions: SessionInfo[];
}

export interface SessionCreatedMessage {
  type: 'session_created';
  sessionId: string;
  workingDirectory: string;
  skipPermissions?: boolean;
}

export interface SessionConnectedMessage {
  type: 'session_connected';
  sessionId: string;
  workingDirectory: string;
}

export interface ProjectDirsResultMessage {
  type: 'project_dirs_result';
  directories: string[];
}

export interface ProjectCreatedMessage {
  type: 'project_created';
  path: string;
  name: string;
}

// Claude streaming events
export interface ClaudeInitMessage {
  type: 'claude_init';
  sessionId: string;
  data: {
    model?: string;
    tools?: string[];
    sessionId?: string;
  };
}

export interface ClaudeStreamMessage {
  type: 'claude_stream';
  sessionId: string;
  data: {
    type: string;
    content?: string;
    toolName?: string;
    toolInput?: unknown;
    delta?: {
      type?: string;
      text?: string;
      partial_json?: string;
    };
    [key: string]: unknown;
  };
}

export interface ClaudeAssistantMessage {
  type: 'claude_assistant';
  sessionId: string;
  data: {
    message: string;
    toolUse?: {
      name: string;
      input: unknown;
    }[];
  };
}

export interface ClaudeToolUseMessage {
  type: 'claude_tool_use';
  sessionId: string;
  data: {
    toolName: string;
    toolInput: unknown;
    toolUseId: string;
  };
}

export interface ClaudeToolResultMessage {
  type: 'claude_tool_result';
  sessionId: string;
  data: {
    toolUseId: string;
    result: unknown;
  };
}

export interface ClaudeResultMessage {
  type: 'claude_result';
  sessionId: string;
  data: {
    result: string;
    costUsd?: number;
    durationMs?: number;
    numTurns?: number;
    sessionId?: string;
  };
}

export interface ClaudeErrorMessage {
  type: 'claude_error';
  sessionId: string;
  error: string;
}

export interface SessionEndedMessage {
  type: 'session_ended';
  sessionId: string;
  reason: string;
}

export interface SessionCanceledMessage {
  type: 'session_canceled';
  sessionId: string;
}

export interface ErrorMessage {
  type: 'error';
  error: string;
}

export interface SessionsClearedMessage {
  type: 'sessions_cleared';
}

export type ServerMessage =
  | AuthResultMessage
  | SessionListResultMessage
  | SessionCreatedMessage
  | SessionConnectedMessage
  | ProjectDirsResultMessage
  | ProjectCreatedMessage
  | ClaudeInitMessage
  | ClaudeStreamMessage
  | ClaudeAssistantMessage
  | ClaudeToolUseMessage
  | ClaudeToolResultMessage
  | ClaudeResultMessage
  | ClaudeErrorMessage
  | SessionEndedMessage
  | SessionCanceledMessage
  | SessionsClearedMessage
  | ErrorMessage;
