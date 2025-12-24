import jwt from 'jsonwebtoken';
import { config } from './config.js';

const TOKEN_EXPIRY = '24h';

export interface TokenPayload {
  authenticated: boolean;
  iat: number;
  exp: number;
}

export function verifyPassword(password: string): boolean {
  return password === config.password;
}

export function generateToken(): string {
  return jwt.sign({ authenticated: true }, config.jwtSecret, {
    expiresIn: TOKEN_EXPIRY,
  });
}

export function verifyToken(token: string): boolean {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as TokenPayload;
    return decoded.authenticated === true;
  } catch {
    return false;
  }
}
