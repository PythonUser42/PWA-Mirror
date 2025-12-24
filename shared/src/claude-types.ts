// Types for Claude CLI stream-json output

export interface ClaudeInitEvent {
  type: 'system';
  subtype: 'init';
  session_id: string;
  tools?: string[];
  model?: string;
  cwd?: string;
}

export interface ClaudeStreamEvent {
  type: 'stream_event';
  event: {
    type: string;
    index?: number;
    message?: {
      id: string;
      role: string;
      content: unknown[];
      model?: string;
    };
    content_block?: {
      type: string;
      text?: string;
      name?: string;
      input?: unknown;
    };
    delta?: {
      type: string;
      text?: string;
      partial_json?: string;
    };
  };
}

export interface ClaudeAssistantEvent {
  type: 'assistant';
  message: {
    role: 'assistant';
    content: Array<{
      type: 'text' | 'tool_use';
      text?: string;
      name?: string;
      input?: unknown;
      id?: string;
    }>;
  };
  session_id: string;
}

export interface ClaudeUserEvent {
  type: 'user';
  message: {
    role: 'user';
    content: Array<{
      type: 'text' | 'tool_result';
      text?: string;
      tool_use_id?: string;
      content?: unknown;
    }>;
  };
  session_id: string;
}

export interface ClaudeResultEvent {
  type: 'result';
  subtype: 'success' | 'error';
  result?: string;
  is_error?: boolean;
  total_cost_usd?: number;
  duration_ms?: number;
  duration_api_ms?: number;
  num_turns?: number;
  session_id: string;
}

export type ClaudeEvent =
  | ClaudeInitEvent
  | ClaudeStreamEvent
  | ClaudeAssistantEvent
  | ClaudeUserEvent
  | ClaudeResultEvent;
