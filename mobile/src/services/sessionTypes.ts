import type { CurrentUserDto } from '../schemas/api';
import type { ServiceMode } from './errors';

export type SessionScope = Readonly<{ generation: number; signal: AbortSignal }>;
export type RequestCredential = SessionScope & Readonly<{ accessToken: string; revision: number; expiresAt: number }>;
export interface SessionAccess {
  scope(): SessionScope;
  authorize(scope: SessionScope): Promise<RequestCredential>;
  renew(credential: RequestCredential): Promise<RequestCredential>;
  rejectUnauthorized(credential: RequestCredential): Promise<void>;
  assertCurrent(scope: SessionScope): void;
  registerPrivateCleanup?(cleanup: () => void): () => void;
}
export interface RefreshTokenStore {
  read(): Promise<string | null>;
  write(refreshToken: string): Promise<void>;
  clear(): Promise<void>;
}
export type Revocation = 'confirmed' | 'unconfirmed' | 'simulated' | 'not_requested';
export type LogoutResult = Readonly<{
  source: ServiceMode; revocation: Revocation; storageCleared: boolean; privateCleanupComplete: boolean;
}>;
export type SessionNotice = Readonly<{
  reason: 'storage' | 'expired' | 'invalid' | 'unavailable' | 'configuration' | 'cleanup' | 'previous_session' | 'logout';
  logout?: LogoutResult;
}>;
export type SessionSnapshot = Readonly<{
  status: 'restoring' | 'signingIn' | 'anonymous' | 'authenticated' | 'refreshing' | 'error';
  generation: number; user: CurrentUserDto | null; notice?: SessionNotice;
}>;
