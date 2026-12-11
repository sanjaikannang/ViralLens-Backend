import { User, type UserDoc } from "../models/User";
import { AppError, toAppError } from "../errors/AppError";

const DUPLICATE_KEY_CODE = 11000;

function isDuplicateKeyError(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE_KEY_CODE;
}

export async function create(email: string, passwordHash: string): Promise<UserDoc> {
    try {
        return await User.create({ email, passwordHash });
    } catch (error) {
        // The unique index also catches two sign-ups with the same email at the same moment.
        if (isDuplicateKeyError(error)) {
            throw AppError.conflict("An account with this email already exists", "email_taken");
        }
        throw toAppError(error, "Failed to create user");
    }
}

export async function findByEmailWithPassword(email: string): Promise<UserDoc | null> {
    try {
        return await User.findOne({ email }).select("+passwordHash");
    } catch (error) {
        throw toAppError(error, "Failed to look up user");
    }
}

export async function findById(userId: string): Promise<UserDoc | null> {
    try {
        return await User.findById(userId);
    } catch (error) {
        throw toAppError(error, "Failed to look up user");
    }
}

export async function findByRefreshTokenHash(refreshTokenHash: string): Promise<UserDoc | null> {
    try {
        return await User.findOne({ refreshTokenHash });
    } catch (error) {
        throw toAppError(error, "Failed to look up session");
    }
}

export async function saveRefreshToken(userId: string, refreshTokenHash: string, expiresAt: Date): Promise<void> {
    try {
        await User.updateOne({ _id: userId }, { $set: { refreshTokenHash, refreshExpiresAt: expiresAt } });
    } catch (error) {
        throw toAppError(error, "Failed to save session");
    }
}

export async function clearRefreshToken(refreshTokenHash: string): Promise<void> {
    try {
        await User.updateOne({ refreshTokenHash }, { $unset: { refreshTokenHash: "", refreshExpiresAt: "" } });
    } catch (error) {
        throw toAppError(error, "Failed to end session");
    }
}