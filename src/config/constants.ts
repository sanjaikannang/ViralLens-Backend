export const AUTH = {
    BCRYPT_COST: 12,
    PASSWORD_MIN_LENGTH: 8,
    PASSWORD_MAX_LENGTH: 72, // bcrypt ignores everything after 72 bytes
    ACCESS_TOKEN_TTL_SECONDS: 15 * 60,
    REFRESH_TOKEN_TTL_MS: 7 * 24 * 60 * 60 * 1000,
    REFRESH_TOKEN_BYTES: 32,
} as const;

export const COOKIE = {
    ACCESS_NAME: "access_token",
    REFRESH_NAME: "refresh_token",
    ACCESS_PATH: "/",
    REFRESH_PATH: "/api/auth",
} as const;
