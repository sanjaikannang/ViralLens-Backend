import type { z } from "zod";
import { AppError } from "../errors/AppError";

/** Parses data with a zod schema. Throws a 400 AppError with the first problem found. */
export function validate<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
    const result = schema.safeParse(data);
    if (!result.success) {
        const message = result.error.issues[0]?.message ?? "Invalid input";
        throw AppError.badRequest(message, "validation_error");
    }
    return result.data;
}