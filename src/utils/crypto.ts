import crypto from "crypto";

export const sha256 = (value: string): string => crypto.createHash("sha256").update(value).digest("hex");

export const generateRandomToken = (bytes: number): string => crypto.randomBytes(bytes).toString("hex");