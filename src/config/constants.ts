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

export const UPLOAD = {
    MAX_FILE_SIZE_BYTES: 20 * 1024 * 1024, // 20 MB
    ALLOWED_EXTENSIONS: [".pdf", ".txt", ".md", ".csv"] as const,
} as const;

export const RAG = {
    TEXT_CHUNK_MAX_CHARS: 1000,
    TEXT_CHUNK_OVERLAP_CHARS: 150,
    TABLE_CHUNK_MAX_CHARS: 1800,
    EMBEDDING_BATCH_SIZE: 20,
    VECTOR_TOP_K: 8,
    VECTOR_NUM_CANDIDATES: 100,
    // Atlas cosine vectorSearchScore is (1 + cos) / 2, so orthogonal vectors score 0.50.
    MIN_VECTOR_SCORE: 0.58,
    HISTORY_TURNS_LIMIT: 6,
} as const;
