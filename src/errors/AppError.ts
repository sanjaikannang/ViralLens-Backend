import { logger } from "../utils/logger";

/** An error we expect and can safely show to the user. */
export class AppError extends Error {
    constructor(
        public readonly statusCode: number,
        public readonly code: string,
        message: string
    ) {
        super(message);
        this.name = "AppError";
        Object.setPrototypeOf(this, AppError.prototype);
    }

    static badRequest(message: string, code = "bad_request") {
        return new AppError(400, code, message);
    }
    static unauthorized(message = "Not logged in", code = "unauthorized") {
        return new AppError(401, code, message);
    }
    static forbidden(message = "Forbidden", code = "forbidden") {
        return new AppError(403, code, message);
    }
    static notFound(message = "Not found", code = "not_found") {
        return new AppError(404, code, message);
    }
    static conflict(message: string, code = "conflict") {
        return new AppError(409, code, message);
    }
    static internal(message = "Something went wrong", code = "internal_error") {
        return new AppError(500, code, message);
    }
}

/**
 * Keeps AppErrors as they are. Logs anything else and hides it behind a safe message,
 * so database or library details never reach the user.
 */
export function toAppError(error: unknown, fallbackMessage: string): AppError {
    if (error instanceof AppError) return error;
    logger.error(fallbackMessage, error);
    return AppError.internal(fallbackMessage);
}