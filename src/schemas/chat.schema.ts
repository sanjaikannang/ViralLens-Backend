import { z } from "zod";
import { objectIdSchema } from "./document.schema";

export const createChatSchema = z.object({
    title: z.string().trim().min(1).max(120).optional(),
});

export const sessionIdParamSchema = z.object({
    sessionId: z.string().uuid("Invalid chat sessionId"),
});

export const askQuestionSchema = z.object({
    question: z.string().trim().min(1, "Question cannot be empty").max(2000),
    documentIds: z.array(objectIdSchema).max(50).optional(),
});
