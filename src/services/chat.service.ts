import { Types } from "mongoose";
import { v4 as uuidv4 } from "uuid";
import { RAG } from "../config/constants";
import { env } from "../config/env";
import { AppError } from "../errors/AppError";
import type { ChunkType } from "../models/Chunk";
import type { ChatDoc, IChatMessage, ICitation } from "../models/Chat";
import * as chatRepo from "../repositories/chat.repository";
import * as chunkRepo from "../repositories/chunk.repository";
import * as documentRepo from "../repositories/document.repository";
import { logger } from "../utils/logger";
import * as geminiService from "./gemini.service";

export interface HydratedCitation {
    n: number;
    chunkId: string;
    documentId: string;
    filename: string;
    page: number;
    type?: ChunkType;
    snippet?: string;
    deleted: boolean;
}

export interface PublicChatMessage {
    role: "user" | "assistant";
    content: string;
    citations: HydratedCitation[];
    refused?: boolean;
    createdAt: Date;
}

export interface PublicChatSummary {
    sessionId: string;
    title: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface PublicChatDetails extends PublicChatSummary {
    messages: PublicChatMessage[];
}

function toChatSummary(chat: ChatDoc): PublicChatSummary {
    return {
        sessionId: chat.sessionId,
        title: chat.title,
        createdAt: chat.createdAt,
        updatedAt: chat.updatedAt,
    };
}

function buildTitleFromQuestion(question: string): string {
    const cleaned = question.replace(/\s+/g, " ").trim();
    return cleaned.length <= 60 ? cleaned : `${cleaned.slice(0, 57)}...`;
}

function rerankWithKeywords(
    question: string,
    hits: chunkRepo.VectorSearchHit[]
): chunkRepo.VectorSearchHit[] {
    const tokens = Array.from(
        new Set(
            question
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 3 || /^\d+$/.test(t))
        )
    );

    if (tokens.length === 0) return hits.slice(0, RAG.VECTOR_TOP_K);

    const scored = hits.map((hit) => {
        const lower = hit.text.toLowerCase();
        let matchCount = 0;
        for (const token of tokens) {
            if (lower.includes(token)) matchCount += 1;
        }
        const keywordBoost = (matchCount / tokens.length) * 0.08;
        return { hit, combinedScore: hit.score + keywordBoost };
    });

    scored.sort((a, b) => b.combinedScore - a.combinedScore);
    return scored.slice(0, RAG.VECTOR_TOP_K).map((s) => s.hit);
}

async function hydrateMessages(
    userId: string,
    messages: IChatMessage[]
): Promise<PublicChatMessage[]> {
    const chunkIdSet = new Set<string>();
    for (const msg of messages) {
        for (const citation of msg.citations ?? []) {
            chunkIdSet.add(citation.chunkId.toString());
        }
    }

    const chunks = await chunkRepo.findChunksByIdsForUser(userId, Array.from(chunkIdSet));
    const chunkMap = new Map(chunks.map((c) => [c._id.toString(), c]));

    return messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
        refused: msg.refused,
        createdAt: msg.createdAt,
        citations: (msg.citations ?? []).map((citation) => {
            const chunk = chunkMap.get(citation.chunkId.toString());
            return {
                n: citation.n,
                chunkId: citation.chunkId.toString(),
                documentId: citation.documentId.toString(),
                filename: chunk?.filename ?? citation.filename,
                page: chunk?.page ?? citation.page,
                type: chunk?.type,
                snippet: chunk?.text,
                deleted: !chunk,
            };
        }),
    }));
}

export async function createChat(userId: string, title?: string): Promise<PublicChatSummary> {
    const chat = await chatRepo.createChat(userId, uuidv4(), title ?? "New chat");
    return toChatSummary(chat);
}

export async function listChats(userId: string): Promise<PublicChatSummary[]> {
    const chats = await chatRepo.listChatsForUser(userId);
    return chats.map(toChatSummary);
}

export async function getChat(userId: string, sessionId: string): Promise<PublicChatDetails> {
    const chat = await chatRepo.findChatBySessionForUser(userId, sessionId);
    if (!chat) {
        throw AppError.notFound("Chat session not found", "chat_not_found");
    }
    const messages = await hydrateMessages(userId, chat.messages);
    return {
        ...toChatSummary(chat),
        messages,
    };
}

export async function deleteChat(userId: string, sessionId: string): Promise<void> {
    const deletedCount = await chatRepo.deleteChatForUser(userId, sessionId);
    if (deletedCount === 0) {
        throw AppError.notFound("Chat session not found", "chat_not_found");
    }
}

export async function askQuestion(params: {
    userId: string;
    sessionId: string;
    question: string;
    documentIds?: string[];
}): Promise<{ chat: PublicChatSummary; message: PublicChatMessage }> {
    const chat = await chatRepo.findChatBySessionForUser(params.userId, params.sessionId);
    if (!chat) {
        throw AppError.notFound("Chat session not found", "chat_not_found");
    }

    const scopedDocIds =
        params.documentIds && params.documentIds.length > 0
            ? Array.from(new Set(params.documentIds))
            : undefined;

    if (scopedDocIds) {
        const docs = await documentRepo.findActiveByIdsForUser(params.userId, scopedDocIds);
        if (docs.length !== scopedDocIds.length) {
            throw AppError.badRequest(
                "One or more selected documents are missing, inactive, or not ready",
                "invalid_document_scope"
            );
        }
    }

    const activeChunkCount = await chunkRepo.countActiveChunksForUser(params.userId, scopedDocIds);
    const nextTitle =
        chat.messages.length === 0 && chat.title === "New chat"
            ? buildTitleFromQuestion(params.question)
            : undefined;

    let assistantContent: string;
    let refused = false;
    let savedCitations: ICitation[] = [];
    const hydratedLookup = new Map<string, chunkRepo.VectorSearchHit>();

    if (activeChunkCount === 0) {
        refused = true;
        assistantContent =
            "You do not have any ready active documents to search yet. Please upload a document first.";
    } else {
        const queryVector = await geminiService.embedQuery(params.question);
        const rawHits = await chunkRepo.vectorSearchActiveChunks({
            userId: params.userId,
            queryVector,
            documentIds: scopedDocIds,
            limit: Math.max(RAG.VECTOR_TOP_K * 2, 12),
        });

        if (rawHits.length === 0) {
            logger.warn(
                `Atlas $vectorSearch returned 0 hits while user has ${activeChunkCount} active chunks. Verify Atlas search index "${env.ATLAS_VECTOR_INDEX_NAME}" exists and is ready.`
            );
        }

        const topScore = rawHits[0]?.score ?? 0;
        if (rawHits.length === 0 || topScore < RAG.MIN_VECTOR_SCORE) {
            refused = true;
            assistantContent =
                "I could not find relevant evidence in your active documents to answer that reliably.";
        } else {
            const topHits = rerankWithKeywords(params.question, rawHits);
            const contexts = topHits.map((hit, idx) => {
                hydratedLookup.set(hit._id.toString(), hit);
                return {
                    n: idx + 1,
                    filename: hit.filename,
                    page: hit.page,
                    type: hit.type,
                    text: hit.text,
                };
            });

            const recentHistory = chat.messages.slice(-RAG.HISTORY_TURNS_LIMIT).map((m) => ({
                role: m.role,
                content: m.content,
            }));

            const generated = await geminiService.generateGroundedAnswer({
                question: params.question,
                history: recentHistory,
                contexts,
            });

            assistantContent = generated.answer;
            refused = generated.refused;

            if (!refused) {
                savedCitations = generated.citedNumbers
                    .map((n) => {
                        const hit = topHits[n - 1];
                        if (!hit) return null;
                        return {
                            n,
                            chunkId: new Types.ObjectId(hit._id),
                            documentId: new Types.ObjectId(hit.documentId),
                            filename: hit.filename,
                            page: hit.page,
                        };
                    })
                    .filter((item): item is ICitation => item !== null);
            }
        }
    }

    const updatedChat = await chatRepo.appendMessages({
        userId: params.userId,
        sessionId: params.sessionId,
        title: nextTitle,
        messages: [
            { role: "user", content: params.question, citations: [] },
            {
                role: "assistant",
                content: assistantContent,
                citations: savedCitations,
                refused,
            },
        ],
    });

    if (!updatedChat) {
        throw AppError.notFound("Chat session not found", "chat_not_found");
    }

    const lastMessage = updatedChat.messages[updatedChat.messages.length - 1];
    const responseCitations: HydratedCitation[] = savedCitations.map((citation) => {
        const hit = hydratedLookup.get(citation.chunkId.toString());
        return {
            n: citation.n,
            chunkId: citation.chunkId.toString(),
            documentId: citation.documentId.toString(),
            filename: citation.filename,
            page: citation.page,
            type: hit?.type,
            snippet: hit?.text,
            deleted: false,
        };
    });

    return {
        chat: toChatSummary(updatedChat),
        message: {
            role: "assistant",
            content: lastMessage.content,
            citations: responseCitations,
            refused: lastMessage.refused,
            createdAt: lastMessage.createdAt,
        },
    };
}
