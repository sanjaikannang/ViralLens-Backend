import { AUTH } from "../config/constants";
import { signAccessToken } from "../utils/jwt";
import { toAppError } from "../errors/AppError";
import type { SessionTokens } from "../types/auth.types";
import { generateRandomToken, sha256 } from "../utils/crypto";
import * as userRepository from "../repositories/user.repository";

/**
 * Starts a session: a short-lived access token plus a long-lived refresh token.
 * Only a hash of the refresh token is stored, so a database leak cannot be used to log in.
 * Saving a new hash replaces the old one, so the previous refresh token stops working.
 */
export async function createSession(userId: string): Promise<SessionTokens> {
    try {
        const refreshToken = generateRandomToken(AUTH.REFRESH_TOKEN_BYTES);
        const expiresAt = new Date(Date.now() + AUTH.REFRESH_TOKEN_TTL_MS);
        await userRepository.saveRefreshToken(userId, sha256(refreshToken), expiresAt);
        return { accessToken: signAccessToken(userId), refreshToken };
    } catch (error) {
        throw toAppError(error, "Failed to create session");
    }
}

export async function revokeSession(refreshToken: string | undefined): Promise<void> {
    try {
        if (!refreshToken) return;
        await userRepository.clearRefreshToken(sha256(refreshToken));
    } catch (error) {
        throw toAppError(error, "Failed to end session");
    }
}