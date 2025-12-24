# PWA-Mirror

> Control Claude Code CLI from your phone

PWA-Mirror lets you run Claude Code on your computer while chatting from your phone or any browser. Perfect for coding from the couch, pair programming on the go, or keeping an eye on long-running tasks.

<p align="center">
  <img src="demo.gif" alt="PWA-Mirror Demo" width="300">
</p>

## Features

- **Remote Control** - Send prompts to Claude Code from any device
- **Real-time Streaming** - Watch responses stream in as Claude thinks
- **Stop Generation** - Cancel running requests mid-execution
- **Tool Visualization** - See which tools Claude uses (Read, Write, Bash, etc.)
- **Copy Code Blocks** - One-click copy for code snippets
- **Dark/Light Mode** - Toggle theme to your preference
- **Multi-Session** - Run multiple Claude sessions in different project directories
- **Create Projects** - Start new projects directly from your phone
- **Skip Permissions Mode** - Auto-approve tool calls for uninterrupted workflows
- **Session Resume** - Pick up where you left off
- **Auto Cleanup** - Stale sessions automatically cleaned up after 1 hour
- **PWA Support** - Install as an app on your phone
- **Secure** - Password protected with JWT authentication

## How It Works

```
┌─────────────┐         ┌─────────────┐         ┌─────────────┐
│   Phone     │◄──────►│   Server    │◄──────►│ Claude CLI  │
│   (PWA)     │   WS   │  (Express)  │  spawn  │             │
└─────────────┘         └─────────────┘         └─────────────┘
```

Your phone connects to a local server via WebSocket. The server spawns Claude Code CLI processes and streams the output back to your phone in real-time.

## Quick Start

### Prerequisites

- Node.js 18+
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated
- Network access between your phone and computer (same WiFi or Tailscale)

### Installation

```bash
# Clone the repo
git clone https://github.com/PythonUser42/PWA-Mirror.git
cd PWA-Mirror

# Install dependencies
npm install

# Configure environment
cp .env.example .env
```

Edit `.env`:

```bash
# Required: Set a secure password
PASSWORD=your-secure-password

# Required: Add your project directories
PROJECT_DIRS=/path/to/project1,/path/to/project2
```

### Running

```bash
# Development (with hot reload)
npm run dev

# Production
npm run build
npm start
```

The server runs on `http://localhost:3847` by default.

### Connect from Your Phone

The easiest way is with [Tailscale](https://tailscale.com) - a free VPN that lets you access your computer from anywhere:

1. Install Tailscale on your computer and phone
2. Run `npm run dev` - it will show your Tailscale IP:
   ```
   ╔═══════════════════════════════════════════════════════╗
   ║                    PWA-Mirror                         ║
   ║              Remote Claude Code Control               ║
   ╠═══════════════════════════════════════════════════════╣
   ║  Server running on:                                   ║
   ║    • Local:     http://localhost:3847                 ║
   ║    • Tailscale: http://100.x.x.x:3847                 ║
   ╚═══════════════════════════════════════════════════════╝
   ```
3. Open the Tailscale URL on your phone
4. Enter your password and start chatting!

**Why Tailscale?**
- Works from anywhere (home, coffee shop, mobile data)
- No port forwarding needed
- Encrypted end-to-end
- Free for personal use

## Project Structure

```
PWA-Mirror/
├── client/          # PWA frontend (Vite + TypeScript)
├── server/          # Backend (Express + WebSocket)
├── shared/          # Shared TypeScript types
└── .env             # Configuration
```

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3847` |
| `PASSWORD` | Authentication password | (required) |
| `PROJECT_DIRS` | Comma-separated project paths | (required) |
| `CLAUDE_PATH` | Path to Claude CLI | `claude` |

## Security Notes

- Always use a strong password
- The server should only be accessible on trusted networks
- Consider using Tailscale for secure remote access
- JWT tokens are stored in localStorage

## Development

```bash
# Run both client and server with hot reload
npm run dev

# Run only server
npm run dev:server

# Run only client
npm run dev:client

# Type check all packages
npm run typecheck

# Build for production
npm run build
```

## License

MIT
