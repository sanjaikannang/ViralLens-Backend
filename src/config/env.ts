import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().default(4000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
});

function loadEnv() {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
        // The logger is not used here: it depends on nothing, and config must load first.
        console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
        process.exit(1);
    }
    const data = parsed.data;
    return { ...data, isProd: data.NODE_ENV === "production" };
}

export const env = loadEnv();
