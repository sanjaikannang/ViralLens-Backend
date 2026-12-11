import { logger } from "../utils/logger";
import { AppError } from "../errors/AppError";
import type { ErrorRequestHandler } from "express";

function normalizeError(error: unknown): AppError {
    if (error instanceof AppError) return error;

    // Errors thrown by express.json() for bad or oversized request bodies.
    const bodyErrorType = (error as { type?: string } | null)?.type;
    if (bodyErrorType === "entity.parse.failed") {
        return AppError.badRequest("Request body is not valid JSON", "invalid_json");
    }
    if (bodyErrorType === "entity.too.large") {
        return new AppError(413, "payload_too_large", "Request body is too large");
    }

    logger.error("Unhandled error", error);
    return AppError.internal();
}

/** The one place where every error becomes an HTTP response. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    const appError = normalizeError(error);
    res.status(appError.statusCode).json({
        error: { code: appError.code, message: appError.message },
    });
};