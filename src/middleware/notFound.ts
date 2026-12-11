import { AppError } from "../errors/AppError";
import type { NextFunction, Request, Response } from "express";

export function notFound(_req: Request, _res: Response, next: NextFunction): void {
    next(AppError.notFound("Route not found"));
}