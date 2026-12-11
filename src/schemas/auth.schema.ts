import { z } from "zod";
import { AUTH } from "../config/constants";

const emailField = z.string().trim().toLowerCase().email("Enter a valid email");

export const registerSchema = z.object({
    email: emailField,
    password: z
        .string()
        .min(AUTH.PASSWORD_MIN_LENGTH, `Password must be at least ${AUTH.PASSWORD_MIN_LENGTH} characters`)
        .max(AUTH.PASSWORD_MAX_LENGTH, `Password must be at most ${AUTH.PASSWORD_MAX_LENGTH} characters`),
});

export const loginSchema = z.object({
    email: emailField,
    password: z.string().min(1, "Enter your password").max(200, "Password is too long"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;