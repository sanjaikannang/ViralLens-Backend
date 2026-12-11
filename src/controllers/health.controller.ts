import { sendSuccess } from "../utils/response";
import type { NextFunction, Request, Response } from "express";

export function getHealth(_req: Request, res: Response, next: NextFunction): void {
    try {
        sendSuccess(res, { ok: true });
    } catch (error) {
        next(error);
    }
}