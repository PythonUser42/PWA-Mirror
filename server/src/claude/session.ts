import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { ClaudeEvent, ImageAttachment } from '@pwa-mirror/shared';

export interface SessionOptions {
  claudePath?: string;
  model?: string;
  systemPrompt?: string;
  skipPermissions?: boolean;
}

export interface ClaudeSessionEvents {
  init: (data: { sessionId: string; model?: string; tools?: string[] }) => void;
  stream: (data: ClaudeEvent) => void;
  assistant: (data: { message: string; toolUse?: { name: string; input: unknown }[] }) => void;
  toolUse: (data: { toolName: string; toolInput: unknown; toolUseId: string }) => void;
  toolResult: (data: { toolUseId: string; result: unknown }) => void;
  result: (data: { result: string; costUsd?: number; durationMs?: number; numTurns?: number; sessionId?: string }) => void;
  error: (error: string) => void;
  close: (code: number | null) => void;
}

export class ClaudeSession extends EventEmitter {
  public readonly id: string;
  public readonly workingDirectory: string;
  public readonly createdAt: Date;
  public readonly skipPermissions: boolean;
  public lastActivity: Date;

  private process: ChildProcess | null = null;
  private buffer: string = '';
  private claudePath: string;
  private claudeSessionId: string | null = null;
  private isFirstMessage: boolean = true;

  constructor(id: string, workingDirectory: string, options: SessionOptions = {}) {
    super();
    this.id = id;
    this.workingDirectory = workingDirectory;
    this.createdAt = new Date();
    this.lastActivity = new Date();
    this.claudePath = options.claudePath || 'claude';
    this.skipPermissions = options.skipPermissions ?? false;
  }

  public get isActive(): boolean {
    return this.process !== null && !this.process.killed;
  }

  public async sendMessage(message: string, attachments?: ImageAttachment[]): Promise<void> {
    this.lastActivity = new Date();

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
    ];

    if (this.skipPermissions) {
      args.push('--dangerously-skip-permissions');
    }

    // Resume session if we have a previous Claude session ID
    if (this.claudeSessionId && !this.isFirstMessage) {
      args.push('--resume', this.claudeSessionId);
    }

    // Handle image attachments - save to temp files and add BEFORE message
    const tempFiles: string[] = [];
    if (attachments && attachments.length > 0) {
      for (const attachment of attachments) {
        try {
          // Get file extension from MIME type
          const ext = attachment.type.split('/')[1] || 'png';
          const tempPath = join(tmpdir(), `pwa-mirror-${attachment.id}.${ext}`);

          // Decode base64 and write to temp file
          const buffer = Buffer.from(attachment.data, 'base64');
          await fs.writeFile(tempPath, buffer);

          tempFiles.push(tempPath);
          args.push(tempPath);
        } catch (err) {
          console.error(`[Claude] Failed to write temp image:`, err);
        }
      }
    }

    // Add the user message AFTER images
    args.push(message);

    // Ensure PATH includes standard system directories for cross-platform compatibility
    const isMac = process.platform === 'darwin';
    const homebrewPath = isMac ? '/opt/homebrew/bin:' : '';
    const systemPath = `${homebrewPath}/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`;
    const currentPath = process.env.PATH || '';
    const fullPath = `${systemPath}:${currentPath}`;

    this.process = spawn(this.claudePath, args, {
      cwd: this.workingDirectory,
      env: {
        ...process.env,
        PATH: fullPath,
        HOME: process.env.HOME,
        USER: process.env.USER,
        SHELL: process.env.SHELL || '/bin/zsh',
      },
      stdio: ['ignore', 'pipe', 'pipe'],  // Ignore stdin since message is passed as arg
      detached: false,
    });

    this.isFirstMessage = false;
    this.buffer = '';

    this.process.stdout?.on('data', (chunk: Buffer) => {
      this.handleOutput(chunk.toString());
    });

    this.process.stderr?.on('data', (chunk: Buffer) => {
      // stderr often contains progress info, not just errors - ignore for cleaner logs
    });

    this.process.on('close', (code) => {
      this.process = null;
      this.emit('close', code);

      // Clean up temp files
      for (const tempFile of tempFiles) {
        fs.unlink(tempFile).catch((err) => {
          console.warn(`[Claude] Failed to delete temp file ${tempFile}:`, err.message);
        });
      }
    });

    this.process.on('error', (err) => {
      console.error(`[Claude] Process error: ${err.message}`);
      this.emit('error', err.message);
    });
  }

  private handleOutput(data: string): void {
    this.buffer += data;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.trim()) {
        this.parseLine(line.trim());
      }
    }
  }

  private parseLine(line: string): void {
    try {
      const event = JSON.parse(line) as ClaudeEvent;
      this.emit('stream', event);
      // Only process non-assistant events to avoid duplicates
      // (assistant content is already handled via the stream event on the client)
      if (event.type !== 'assistant') {
        this.processEvent(event);
      }
    } catch {
      // Not JSON - might be a status message, ignore
    }
  }

  private processEvent(event: ClaudeEvent): void {
    switch (event.type) {
      case 'system':
        if (event.subtype === 'init') {
          this.claudeSessionId = event.session_id;
          this.emit('init', {
            sessionId: event.session_id,
            model: event.model,
            tools: event.tools,
          });
        }
        break;

      case 'assistant':
        const assistantContent = event.message.content;
        let textContent = '';
        const toolUses: { name: string; input: unknown }[] = [];

        for (const block of assistantContent) {
          if (block.type === 'text' && block.text) {
            textContent += block.text;
          } else if (block.type === 'tool_use') {
            toolUses.push({
              name: block.name!,
              input: block.input,
            });
            this.emit('toolUse', {
              toolName: block.name!,
              toolInput: block.input,
              toolUseId: block.id!,
            });
          }
        }

        this.emit('assistant', {
          message: textContent,
          toolUse: toolUses.length > 0 ? toolUses : undefined,
        });
        break;

      case 'user':
        // Tool results come back as user messages
        for (const block of event.message.content) {
          if (block.type === 'tool_result' && block.tool_use_id) {
            this.emit('toolResult', {
              toolUseId: block.tool_use_id,
              result: block.content,
            });
          }
        }
        break;

      case 'result':
        this.emit('result', {
          result: event.result || '',
          costUsd: event.total_cost_usd,
          durationMs: event.duration_ms,
          numTurns: event.num_turns,
          sessionId: event.session_id,
        });
        break;
    }
  }

  public terminate(): void {
    if (this.process && !this.process.killed) {
      this.process.kill('SIGTERM');
      this.process = null;
    }
  }

  public cancel(): boolean {
    if (this.process && !this.process.killed) {
      this.process.kill('SIGTERM');
      this.process = null;
      return true;
    }
    return false;
  }
}
