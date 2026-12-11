import { env } from "../config/env";
import { AUTH, COOKIE } from "../config/constants";
import type { CookieOptions, Response } from "express";
import type { SessionTokens } from "../types/auth.types";

const baseOptions: CookieOptions = {
    httpOnly: true, // JavaScript in the browser cannot read these cookies
    secure: env.isProd,
    sameSite: "lax",
};

export function setAuthCookies(res: Response, tokens: SessionTokens): void {
    res.cookie(COOKIE.ACCESS_NAME, tokens.accessToken, {
        ...baseOptions,
        path: COOKIE.ACCESS_PATH,
        maxAge: AUTH.ACCESS_TOKEN_TTL_SECONDS * 1000,
    });
    res.cookie(COOKIE.REFRESH_NAME, tokens.refreshToken, {
        ...baseOptions,
        path: COOKIE.REFRESH_PATH,
        maxAge: AUTH.REFRESH_TOKEN_TTL_MS,
    });
}

export function clearAuthCookies(res: Response): void {
    res.clearCookie(COOKIE.ACCESS_NAME, { ...baseOptions, path: COOKIE.ACCESS_PATH });
    res.clearCookie(COOKIE.REFRESH_NAME, { ...baseOptions, path: COOKIE.REFRESH_PATH });
}