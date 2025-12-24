# PWA-Mirror

Remote control interface for Claude Code CLI via WebSocket.

## Architecture

- **client/** - PWA frontend built with Vite + vanilla TypeScript
- **server/** - Express + WebSocket server that spawns Claude CLI
- **shared/** - TypeScript interfaces for the WebSocket protocol

## Key Files

- `server/src/claude/session.ts` - Spawns and manages Claude CLI processes
- `server/src/websocket/handler.ts` - WebSocket message routing
- `client/src/services/websocket.ts` - Client WebSocket with reconnection
- `client/src/services/state.ts` - Pub/sub state management
- `shared/src/websocket-protocol.ts` - Message type definitions

## Development

```bash
npm run dev          # Run client + server with hot reload
npm run build        # Build all packages
npm start            # Run production server
```

## How It Works

1. Client connects via WebSocket and authenticates with password
2. User selects a project directory and creates/resumes a session
3. Messages are sent to server, which spawns `claude -p --output-format stream-json`
4. Claude's JSON output is parsed and streamed back to client in real-time
5. Sessions can be resumed using Claude's `--resume` flag
