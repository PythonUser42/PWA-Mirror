import dotenv from 'dotenv';
import { randomBytes } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from project root (one level up from server/)
const projectRoot = path.resolve(__dirname, '../..');
const envPath = path.resolve(projectRoot, '.env');
dotenv.config({ path: envPath });

function getEnvOrDefault(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

function generateSecret(): string {
  return randomBytes(32).toString('hex');
}

export const config = {
  port: parseInt(getEnvOrDefault('PORT', '3847'), 10),
  password: getEnvOrDefault('PASSWORD', 'change-me'),
  jwtSecret: getEnvOrDefault('JWT_SECRET', '') || generateSecret(),
  claudePath: getEnvOrDefault('CLAUDE_PATH', 'claude'),
  projectDirs: getEnvOrDefault('PROJECT_DIRS', '')
    .split(',')
    .map(d => d.trim())
    .filter(d => d.length > 0)
    .map(d => path.resolve(projectRoot, d)), // Resolve relative paths from project root
};

// Warn if using default password
if (config.password === 'change-me') {
  console.warn('⚠️  WARNING: Using default password. Set PASSWORD in .env for security.');
}
