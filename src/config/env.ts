import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().default(4000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 32 characters"),
    CORS_ORIGIN: z.string().default("http://localhost:3000"),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_CHAT_MODEL: z.string().default("gemini-3.8-flash"),
    GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
    GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
    ATLAS_VECTOR_INDEX_NAME: z.string().default("chunk_vector_index"),
});

function loadEnv() {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
        // The logger is not used here: it depends on nothing, and config must load first.
        console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
        process.exit(1);
    }
    const data = parsed.data;
    const corsOrigins = data.CORS_ORIGIN.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);

    return {
        ...data,
        corsOrigins,
        isProd: data.NODE_ENV === "production",
    };
}

export const env = loadEnv();
