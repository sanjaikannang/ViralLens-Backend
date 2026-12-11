import { sha256 } from "../utils/crypto";
import * as tokenService from "./token.service";
import { toPublicUser } from "../utils/user.mapper";
import { AppError, toAppError } from "../errors/AppError";
import type { AuthResult, PublicUser } from "../types/auth.types";
import * as userRepository from "../repositories/user.repository";
import type { LoginInput, RegisterInput } from "../schemas/auth.schema";
import { comparePassword, DUMMY_PASSWORD_HASH, hashPassword } from "../utils/password";

export async function register(input: RegisterInput): Promise<AuthResult> {
    try {
        const passwordHash = await hashPassword(input.password);
        const user = await userRepository.create(input.email, passwordHash);
        const tokens = await tokenService.createSession(user.id);
        return { user: toPublicUser(user), tokens };
    } catch (error) {
        throw toAppError(error, "Registration failed");
    }
}

export async function login(input: LoginInput): Promise<AuthResult> {
    try {
        const user = await userRepository.findByEmailWithPassword(input.email);
        // Always compare, even for an unknown email, so both cases take the same time.
        const passwordMatches = await comparePassword(input.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
        if (!user || !passwordMatches) {
            throw AppError.unauthorized("Invalid email or password", "invalid_credentials");
        }
        const tokens = await tokenService.createSession(user.id);
        return { user: toPublicUser(user), tokens };
    } catch (error) {
        throw toAppError(error, "Login failed");
    }
}

export async function refresh(refreshToken: string | undefined): Promise<AuthResult> {
    try {
        if (!refreshToken) throw AppError.unauthorized("Please log in again");

        const user = await userRepository.findByRefreshTokenHash(sha256(refreshToken));
        const isExpired = !user?.refreshExpiresAt || user.refreshExpiresAt < new Date();
        if (!user || isExpired) throw AppError.unauthorized("Please log in again");

        const tokens = await tokenService.createSession(user.id); // rotates the refresh token
        return { user: toPublicUser(user), tokens };
    } catch (error) {
        throw toAppError(error, "Failed to refresh session");
    }
}

export async function logout(refreshToken: string | undefined): Promise<void> {
    try {
        await tokenService.revokeSession(refreshToken);
    } catch (error) {
        throw toAppError(error, "Logout failed");
    }
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
    try {
        const user = await userRepository.findById(userId);
        if (!user) throw AppError.unauthorized();
        return toPublicUser(user);
    } catch (error) {
        throw toAppError(error, "Failed to load user");
    }
}