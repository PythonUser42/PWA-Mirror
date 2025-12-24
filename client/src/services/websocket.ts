import type { ClientMessage, ServerMessage } from '@pwa-mirror/shared';

type MessageHandler = (message: ServerMessage) => void;

export class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private handlers: Set<MessageHandler> = new Set();
  private messageQueue: ClientMessage[] = [];
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 1000;
  private token: string | null = null;

  public isConnected = false;
  public isAuthenticated = false;

  constructor() {
    // Determine WebSocket URL based on current location
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    this.url = `${protocol}//${host}/ws`;

    // Try to restore token from localStorage
    this.token = localStorage.getItem('pwa-mirror-token');
  }

  public connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);

        this.ws.onopen = () => {
          this.isConnected = true;
          this.reconnectAttempts = 0;

          // If we have a token, try to authenticate with it
          if (this.token) {
            this.send({ type: 'auth', password: this.token });
          }

          // Flush queued messages
          this.flushQueue();
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data) as ServerMessage;
            this.handleMessage(message);
          } catch (e) {
            console.error('[WS] Failed to parse message:', e);
          }
        };

        this.ws.onclose = () => {
          this.isConnected = false;
          this.isAuthenticated = false;
          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('[WS] Error:', error);
          reject(error);
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  private handleMessage(message: ServerMessage): void {
    // Handle auth result specially
    if (message.type === 'auth_result') {
      if (message.success && message.token) {
        this.isAuthenticated = true;
        this.token = message.token;
        localStorage.setItem('pwa-mirror-token', message.token);
      } else {
        this.isAuthenticated = false;
        this.token = null;
        localStorage.removeItem('pwa-mirror-token');
      }
    }

    // Notify all handlers
    for (const handler of this.handlers) {
      handler(message);
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[WS] Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);

    setTimeout(() => {
      this.connect().catch(() => {
        // Will trigger onclose which will retry
      });
    }, delay);
  }

  public send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      this.messageQueue.push(message);
    }
  }

  private flushQueue(): void {
    while (this.messageQueue.length > 0) {
      const message = this.messageQueue.shift();
      if (message) {
        this.send(message);
      }
    }
  }

  public onMessage(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  public authenticate(password: string): void {
    this.send({ type: 'auth', password });
  }

  public logout(): void {
    this.isAuthenticated = false;
    this.token = null;
    localStorage.removeItem('pwa-mirror-token');
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

// Singleton instance
export const wsClient = new WebSocketClient();
