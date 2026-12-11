import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "../config/env";
import { RAG } from "../config/constants";
import { AppError } from "../errors/AppError";
import type { ChunkType } from "../models/Chunk";
import { logger } from "../utils/logger";

export interface PromptContextChunk {
    n: number;
    filename: string;
    page: number;
    type: ChunkType;
    text: string;
}

export interface ConversationTurn {
    role: "user" | "assistant";
    content: string;
}

export interface GroundedAnswerResult {
    answer: string;
    refused: boolean;
    citedNumbers: number[];
}

export interface DocumentOverview {
    summary: string;
    suggestedQuestions: string[];
}

const groundedAnswerSchema = z.object({
    answer: z.string().min(1),
    refused: z.boolean(),
    citedNumbers: z.array(z.number().int().positive()).default([]),
});

const documentOverviewSchema = z.object({
    summary: z.string().min(1),
    suggestedQuestions: z.array(z.string().min(1)).max(5).default([]),
});

let cachedClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
        throw AppError.internal(
            "GEMINI_API_KEY is not configured on the server",
            "missing_gemini_key"
        );
    }
    if (!cachedClient) {
        cachedClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return cachedClient;
}

function isRetryableGeminiError(error: unknown): boolean {
    if (typeof error !== "object" || error === null) return false;
    const status = (error as { status?: number }).status;
    const message = String((error as { message?: unknown }).message ?? "").toLowerCase();
    return (
        status === 429 ||
        status === 503 ||
        status === 500 ||
        message.includes("429") ||
        message.includes("resource_exhausted") ||
        message.includes("rate limit")
    );
}

async function withRetry<T>(operation: () => Promise<T>, label: string): Promise<T> {
    const maxAttempts = 4;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            lastError = error;
            if (!isRetryableGeminiError(error) || attempt === maxAttempts) {
                throw error;
            }
            const delayMs = 800 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
            logger.warn(`${label} hit retryable error (attempt ${attempt}/${maxAttempts}), waiting ${delayMs}ms`);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }

    throw lastError;
}

function parseJsonResponse<S extends z.ZodType>(schema: S, rawText: string): z.output<S> {
    const cleaned = rawText
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "");
    const parsedJson = JSON.parse(cleaned);
    return schema.parse(parsedJson);
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const ai = getClient();
    const vectors: number[][] = [];

    for (let i = 0; i < texts.length; i += RAG.EMBEDDING_BATCH_SIZE) {
        const batch = texts.slice(i, i + RAG.EMBEDDING_BATCH_SIZE);
        const response = await withRetry(
            () =>
                ai.models.embedContent({
                    model: env.GEMINI_EMBEDDING_MODEL,
                    contents: batch,
                    config: {
                        taskType: "RETRIEVAL_DOCUMENT",
                        outputDimensionality: env.GEMINI_EMBEDDING_DIMENSIONS,
                    },
                }),
            "Gemini embedDocuments"
        );

        const embeddings = response.embeddings ?? [];
        if (embeddings.length !== batch.length) {
            throw AppError.internal(
                "Gemini returned an unexpected number of embeddings",
                "embedding_mismatch"
            );
        }

        for (const item of embeddings) {
            if (!item.values || item.values.length === 0) {
                throw AppError.internal("Gemini returned an empty embedding vector", "empty_embedding");
            }
            vectors.push(item.values);
        }
    }

    return vectors;
}

export async function embedQuery(query: string): Promise<number[]> {
    const ai = getClient();
    const response = await withRetry(
        () =>
            ai.models.embedContent({
                model: env.GEMINI_EMBEDDING_MODEL,
                contents: query,
                config: {
                    taskType: "RETRIEVAL_QUERY",
                    outputDimensionality: env.GEMINI_EMBEDDING_DIMENSIONS,
                },
            }),
        "Gemini embedQuery"
    );

    const vector = response.embeddings?.[0]?.values;
    if (!vector || vector.length === 0) {
        throw AppError.internal("Failed to generate query embedding", "empty_embedding");
    }
    return vector;
}

export async function generateDocumentOverview(
    filename: string,
    sampleText: string
): Promise<DocumentOverview | null> {
    if (!env.GEMINI_API_KEY || !sampleText.trim()) return null;

    try {
        const ai = getClient();
        const response = await withRetry(
            () =>
                ai.models.generateContent({
                    model: env.GEMINI_CHAT_MODEL,
                    contents: [
                        `Filename: ${filename}`,
                        "",
                        "Document excerpt:",
                        sampleText.slice(0, 6000),
                    ].join("\n"),
                    config: {
                        temperature: 0.2,
                        responseMimeType: "application/json",
                        systemInstruction: [
                            "You summarize uploaded documents so users unfamiliar with a file quickly know what it contains.",
                            "Return ONLY valid JSON matching:",
                            '{"summary": "2 concise sentences describing what this document is and its key topics.", "suggestedQuestions": ["question 1", "question 2", "question 3"]}',
                            "Base everything strictly on the provided excerpt.",
                        ].join("\n"),
                    },
                }),
            "Gemini generateDocumentOverview"
        );

        if (!response.text) return null;
        const parsed = parseJsonResponse(documentOverviewSchema, response.text);
        return {
            summary: parsed.summary.trim(),
            suggestedQuestions: parsed.suggestedQuestions.slice(0, 3),
        };
    } catch (error) {
        logger.warn("Document overview generation skipped", error);
        return null;
    }
}

export async function generateGroundedAnswer(params: {
    question: string;
    history: ConversationTurn[];
    contexts: PromptContextChunk[];
}): Promise<GroundedAnswerResult> {
    const ai = getClient();

    const formattedSources = params.contexts
        .map(
            (ctx) =>
                `[${ctx.n}] Source: ${ctx.filename} (Page ${ctx.page}, ${ctx.type})\n${ctx.text}`
        )
        .join("\n\n---\n\n");

    const historyText =
        params.history.length > 0
            ? params.history
                  .map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content}`)
                  .join("\n")
            : "(No prior conversation)";

    const userPrompt = [
        "Recent conversation:",
        historyText,
        "",
        "Retrieved document excerpts:",
        formattedSources,
        "",
        `Current user question: ${params.question}`,
    ].join("\n");

    const systemInstruction = [
        "You are a strict document-grounded Q&A assistant.",
        "Rules:",
        "1. Answer ONLY using facts explicitly present in the Retrieved document excerpts above. Never use outside knowledge or guess.",
        "2. Cite supporting excerpts inline using bracketed numbers like [1] or [1][2]. Every factual claim must have a citation.",
        "3. Pay close attention to Markdown tables: verify the exact row and column intersection before stating any number or status.",
        "4. If the retrieved excerpts do not contain enough evidence to answer the question accurately, set refused=true, citedNumbers=[], and explain clearly what information could not be found in the user's documents.",
        "5. Return ONLY valid JSON matching this exact shape:",
        '{"answer": "string", "refused": false, "citedNumbers": [1, 2]}',
    ].join("\n");

    const response = await withRetry(
        () =>
            ai.models.generateContent({
                model: env.GEMINI_CHAT_MODEL,
                contents: userPrompt,
                config: {
                    temperature: 0.1,
                    responseMimeType: "application/json",
                    systemInstruction,
                },
            }),
        "Gemini generateGroundedAnswer"
    );

    const rawText = response.text?.trim();
    if (!rawText) {
        throw AppError.internal("Gemini returned an empty response", "empty_llm_response");
    }

    try {
        const parsed = parseJsonResponse(groundedAnswerSchema, rawText);
        const validNumbers = new Set(params.contexts.map((c) => c.n));
        const citedNumbers = Array.from(
            new Set(parsed.citedNumbers.filter((n) => validNumbers.has(n)))
        );

        // If the model claimed it answered without citing any valid excerpt, refuse rather than risk hallucination.
        if (!parsed.refused && citedNumbers.length === 0) {
            return {
                answer:
                    "I could not verify a grounded answer with citations from your active documents.",
                refused: true,
                citedNumbers: [],
            };
        }

        return {
            answer: parsed.answer.trim(),
            refused: parsed.refused,
            citedNumbers: parsed.refused ? [] : citedNumbers,
        };
    } catch (error) {
        logger.error("Failed to parse Gemini JSON answer", { rawText, error });
        throw AppError.internal("Failed to parse model response", "invalid_llm_response");
    }
}
