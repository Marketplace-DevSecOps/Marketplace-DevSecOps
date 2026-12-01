import type { z } from 'zod';
import { currentUserSchema, loginInput, mobileSessionSchema, type MobileSessionDto, type MobileTokensDto } from '../schemas/api';
import type { createAuthService } from './auth';
import { ApiError, type ServiceMode } from './errors';

export interface NormalizedSessionAuth {
  login(body: z.input<typeof loginInput>): Promise<MobileSessionDto>;
  refresh(body: { refreshToken: string }, context?: { refreshTokenExpiresAt: string }): Promise<MobileSessionDto>;
  logout(body: { refreshToken: string }): Promise<void>;
}
// The controller keeps its internal representation; this boundary translates the actual wire DTO.
export function createSessionTransport({
  auth, readUser, now = Date.now, source,
}: {
  auth: ReturnType<typeof createAuthService>;
  readUser: (accessToken: string) => Promise<unknown>;
  now?: () => number; source: ServiceMode;
}): NormalizedSessionAuth {
  function normalize(tokens: MobileTokensDto, user: unknown, receivedAt: number, familyExpiry?: string): MobileSessionDto {
    const identity = currentUserSchema.safeParse(user);
    if (!identity.success) throw new ApiError('invalid_response', { source });
    const parsed = mobileSessionSchema.safeParse({
      accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: identity.data, tokenType: 'Bearer',
      accessTokenExpiresAt: new Date(receivedAt + tokens.expiresIn * 1000).toISOString(),
      refreshTokenExpiresAt: familyExpiry ?? new Date(receivedAt + 7 * 86400_000).toISOString(),
    });
    if (!parsed.success) throw new ApiError('invalid_response', { source });
    return parsed.data;
  }
  return {
    async login(body) {
      const result = await auth.login(body);
      return normalize(result, result.user, now());
    },
    async refresh(body, context) {
      const result = await auth.refresh(body);
      const receivedAt = now();
      // Fresh bearer on a bare transport: never wait for this refresh through the managed client.
      const user = await readUser(result.accessToken);
      return normalize(result, user, receivedAt, context?.refreshTokenExpiresAt);
    },
    logout: (body) => auth.logout(body),
  };
}
