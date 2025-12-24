import express from 'express';
import { createServer } from 'http';
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { WebSocketHandler } from './websocket/handler.js';

function getTailscaleIp(): string | null {
  // Try multiple paths for tailscale CLI (macOS app bundle, homebrew, linux)
  const tailscalePaths = [
    '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
    '/usr/local/bin/tailscale',
    'tailscale',
  ];

  for (const tsPath of tailscalePaths) {
    try {
      const ip = execSync(`"${tsPath}" ip -4 2>/dev/null`, { encoding: 'utf-8' }).trim();
      if (ip) return ip;
    } catch {
      continue;
    }
  }
  return null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = createServer(app);

// Serve static files from client build
const clientPath = path.resolve(__dirname, '../../client/dist');
app.use(express.static(clientPath));

// Fallback to index.html for SPA routing
app.get('*', (req, res) => {
  res.sendFile(path.join(clientPath, 'index.html'));
});

// Initialize WebSocket handler
const wsHandler = new WebSocketHandler(server);

// Graceful shutdown
const shutdown = () => {
  console.log('\n[Server] Shutting down...');
  wsHandler.shutdown();
  server.close(() => {
    console.log('[Server] Closed');
    process.exit(0);
  });
  // Force exit after 2 seconds if graceful shutdown hangs
  setTimeout(() => {
    console.log('[Server] Force exit');
    process.exit(0);
  }, 2000);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Start server
server.listen(config.port, '0.0.0.0', () => {
  const tailscaleIp = getTailscaleIp();
  const tailscaleLine = tailscaleIp
    ? `║    • Tailscale: http://${tailscaleIp}:${config.port}`.padEnd(56) + '║'
    : '║    • Tailscale: Not connected                         ║';

  console.log(`
╔═══════════════════════════════════════════════════════╗
║                    PWA-Mirror                         ║
║              Remote Claude Code Control               ║
╠═══════════════════════════════════════════════════════╣
║  Server running on:                                   ║
║    • Local:     http://localhost:${config.port.toString().padEnd(5)}              ║
${tailscaleLine}
║                                                       ║
║  Open the Tailscale URL on your phone to connect!     ║
╚═══════════════════════════════════════════════════════╝
`);
});
