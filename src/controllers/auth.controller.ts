import { validate } from "../utils/validate";
import { COOKIE } from "../config/constants";
import { AppError } from "../errors/AppError";
import { sendSuccess } from "../utils/response";
import * as authService from "../services/auth.service";
import type { NextFunction, Request, Response } from "express";
import { clearAuthCookies, setAuthCookies } from "../utils/cookies";
import { loginSchema, registerSchema } from "../schemas/auth.schema";

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const input = validate(registerSchema, req.body);
        const { user, tokens } = await authService.register(input);
        setAuthCookies(res, tokens);
        sendSuccess(res, { user }, 201);
    } catch (error) {
        next(error);
    }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const input = validate(loginSchema, req.body);
        const { user, tokens } = await authService.login(input);
        setAuthCookies(res, tokens);
        sendSuccess(res, { user });
    } catch (error) {
        next(error);
    }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { user, tokens } = await authService.refresh(req.cookies?.[COOKIE.REFRESH_NAME]);
        setAuthCookies(res, tokens);
        sendSuccess(res, { user });
    } catch (error) {
        clearAuthCookies(res); // a failed refresh means the old cookies are useless
        next(error);
    }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await authService.logout(req.cookies?.[COOKIE.REFRESH_NAME]);
        clearAuthCookies(res);
        sendSuccess(res, { ok: true });
    } catch (error) {
        next(error);
    }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const user = await authService.getCurrentUser(req.userId);
        sendSuccess(res, { user });
    } catch (error) {
        next(error);
    }
}