import { COOKIE } from "../config/constants";
import { AppError } from "../errors/AppError";
import { verifyAccessToken } from "../utils/jwt";
import type { NextFunction, Request, Response } from "express";

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    try {
        const token: string | undefined = req.cookies?.[COOKIE.ACCESS_NAME];
        if (!token) throw AppError.unauthorized();
        // The userId comes ONLY from the verified token, never from the request body or URL.
        req.userId = verifyAccessToken(token);
        next();
    } catch (error) {
        next(error);
    }
}