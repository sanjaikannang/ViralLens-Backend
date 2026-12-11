import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const objectIdSchema = z.string().regex(objectIdRegex, "Invalid ID format");

export const uploadDocumentBodySchema = z.object({
    groupId: objectIdSchema.optional(),
});

export const listDocumentsQuerySchema = z.object({
    includeHistory: z
        .enum(["true", "false"])
        .optional()
        .transform((val) => val === "true"),
});

export const documentIdParamSchema = z.object({
    id: objectIdSchema,
});

export const chunkIdParamSchema = z.object({
    id: objectIdSchema,
    chunkId: objectIdSchema,
});

export const deleteDocumentQuerySchema = z.object({
    scope: z.enum(["version", "group"]).default("version"),
});
