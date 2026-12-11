import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AUTH } from "../config/constants";
import { AppError } from "../errors/AppError";

export function signAccessToken(userId: string): string {
    return jwt.sign({}, env.JWT_ACCESS_SECRET, {
        subject: userId,
        expiresIn: AUTH.ACCESS_TOKEN_TTL_SECONDS,
    });
}

/** Returns the userId stored in the token, or throws a 401 AppError. */
export function verifyAccessToken(token: string): string {
    try {
        const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
        if (typeof payload === "string" || !payload.sub) {
            throw AppError.unauthorized("Invalid session");
        }
        return payload.sub;
    } catch (error) {
        if (error instanceof AppError) throw error;
        if (error instanceof jwt.TokenExpiredError) {
            throw AppError.unauthorized("Session expired", "token_expired");
        }
        throw AppError.unauthorized("Invalid session");
    }
}