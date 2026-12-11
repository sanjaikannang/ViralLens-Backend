import { Types } from "mongoose";
import { env } from "../config/env";
import { AppError } from "../errors/AppError";
import type { DocumentDoc } from "../models/DocumentModel";
import { parseDocumentBuffer } from "../utils/documentParser";
import * as chunkRepo from "../repositories/chunk.repository";
import * as documentRepo from "../repositories/document.repository";
import * as geminiService from "./gemini.service";

export interface PublicDocument {
    id: string;
    groupId: string;
    version: number;
    isActive: boolean;
    filename: string;
    mimeType?: string;
    sizeBytes?: number;
    pageCount?: number;
    status: string;
    error?: string;
    chunkCount: number;
    summary?: string;
    suggestedQuestions: string[];
    createdAt: Date;
}

export interface PublicChunk {
    id: string;
    documentId: string;
    filename: string;
    chunkIndex: number;
    page: number;
    type: "text" | "table";
    text: string;
}

function toPublicDocument(doc: DocumentDoc): PublicDocument {
    return {
        id: doc._id.toString(),
        groupId: doc.groupId.toString(),
        version: doc.version,
        isActive: doc.isActive,
        filename: doc.filename,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        pageCount: doc.pageCount,
        status: doc.status,
        error: doc.error,
        chunkCount: doc.chunkCount,
        summary: doc.summary,
        suggestedQuestions: doc.suggestedQuestions ?? [],
        createdAt: doc.createdAt,
    };
}

export async function uploadDocument(params: {
    userId: string;
    file: Express.Multer.File;
    groupId?: string;
}): Promise<PublicDocument> {
    let groupId = params.groupId;
    let version = 1;

    if (groupId) {
        const latest = await documentRepo.findLatestInGroup(params.userId, groupId);
        if (!latest) {
            throw AppError.notFound("Target document group not found", "group_not_found");
        }
        version = latest.version + 1;
    } else {
        groupId = new Types.ObjectId().toString();
    }

    const createdDoc = await documentRepo.createDocument({
        userId: params.userId,
        groupId,
        version,
        filename: params.file.originalname,
        mimeType: params.file.mimetype,
        sizeBytes: params.file.size,
    });

    const documentId = createdDoc._id.toString();

    try {
        const parsed = await parseDocumentBuffer(params.file.originalname, params.file.buffer);
        const embeddings = await geminiService.embedDocuments(parsed.chunks.map((c) => c.text));

        await chunkRepo.insertChunks(
            parsed.chunks.map((chunk, idx) => ({
                userId: params.userId,
                documentId,
                groupId,
                filename: params.file.originalname,
                chunkIndex: chunk.chunkIndex,
                page: chunk.page,
                type: chunk.type,
                text: chunk.text,
                embedding: embeddings[idx],
                embeddingModel: env.GEMINI_EMBEDDING_MODEL,
            }))
        );

        const overviewSample = parsed.chunks
            .slice(0, 6)
            .map((c) => `[Page ${c.page}] ${c.text}`)
            .join("\n\n");
        const overview = await geminiService.generateDocumentOverview(
            params.file.originalname,
            overviewSample
        );

        await chunkRepo.activateDocumentChunks(params.userId, groupId, documentId);
        const readyDoc = await documentRepo.markDocumentReadyAndActivate({
            userId: params.userId,
            groupId,
            documentId,
            pageCount: parsed.pageCount,
            chunkCount: parsed.chunks.length,
            summary: overview?.summary,
            suggestedQuestions: overview?.suggestedQuestions ?? [],
        });

        if (!readyDoc) {
            throw AppError.internal("Document disappeared during activation");
        }
        return toPublicDocument(readyDoc);
    } catch (error) {
        // Roll back partial chunks and mark failed without disturbing any existing active version.
        await chunkRepo.deleteByDocumentForUser(params.userId, documentId).catch(() => undefined);
        const message = error instanceof Error ? error.message : "Document ingestion failed";
        await documentRepo.markDocumentFailed(documentId, message).catch(() => undefined);
        throw error;
    }
}

export async function listDocuments(
    userId: string,
    includeHistory: boolean
): Promise<PublicDocument[]> {
    const docs = await documentRepo.listByUser(userId, includeHistory);
    return docs.map(toPublicDocument);
}

export async function getDocumentDetails(
    userId: string,
    documentId: string
): Promise<{ document: PublicDocument; versions: PublicDocument[] }> {
    const doc = await documentRepo.findByIdForUser(userId, documentId);
    if (!doc) {
        throw AppError.notFound("Document not found", "document_not_found");
    }
    const versions = await documentRepo.listVersionsByGroup(userId, doc.groupId.toString());
    return {
        document: toPublicDocument(doc),
        versions: versions.map(toPublicDocument),
    };
}

export async function getDocumentChunk(
    userId: string,
    documentId: string,
    chunkId: string
): Promise<PublicChunk> {
    const chunk = await chunkRepo.findChunkByIdForUser(userId, documentId, chunkId);
    if (!chunk) {
        throw AppError.notFound("Chunk not found", "chunk_not_found");
    }
    return {
        id: chunk._id.toString(),
        documentId: chunk.documentId.toString(),
        filename: chunk.filename,
        chunkIndex: chunk.chunkIndex,
        page: chunk.page,
        type: chunk.type,
        text: chunk.text,
    };
}

export async function activateDocumentVersion(
    userId: string,
    documentId: string
): Promise<PublicDocument> {
    const doc = await documentRepo.findByIdForUser(userId, documentId);
    if (!doc) {
        throw AppError.notFound("Document not found", "document_not_found");
    }
    if (doc.status !== "ready") {
        throw AppError.badRequest(
            "Only documents with status 'ready' can be activated",
            "document_not_ready"
        );
    }

    const groupId = doc.groupId.toString();
    await chunkRepo.activateDocumentChunks(userId, groupId, documentId);
    const updated = await documentRepo.activateExistingVersion(userId, groupId, documentId);
    if (!updated) {
        throw AppError.notFound("Document not found", "document_not_found");
    }
    return toPublicDocument(updated);
}

export async function deleteDocument(
    userId: string,
    documentId: string,
    scope: "version" | "group"
): Promise<{ deletedDocuments: number; deletedChunks: number; promotedDocumentId?: string }> {
    const doc = await documentRepo.findByIdForUser(userId, documentId);
    if (!doc) {
        throw AppError.notFound("Document not found", "document_not_found");
    }

    const groupId = doc.groupId.toString();

    if (scope === "group") {
        const deletedChunks = await chunkRepo.deleteByGroupForUser(userId, groupId);
        const deletedDocuments = await documentRepo.deleteGroupForUser(userId, groupId);
        return { deletedDocuments, deletedChunks };
    }

    const deletedChunks = await chunkRepo.deleteByDocumentForUser(userId, documentId);
    const deletedDocuments = await documentRepo.deleteByIdForUser(userId, documentId);

    // If the deleted version was active, promote the newest remaining ready version if one exists.
    let promotedDocumentId: string | undefined;
    if (doc.isActive) {
        const remaining = await documentRepo.listVersionsByGroup(userId, groupId);
        const fallbackReady = remaining.find((v) => v.status === "ready");
        if (fallbackReady) {
            const fallbackId = fallbackReady._id.toString();
            await chunkRepo.activateDocumentChunks(userId, groupId, fallbackId);
            await documentRepo.activateExistingVersion(userId, groupId, fallbackId);
            promotedDocumentId = fallbackId;
        }
    }

    return { deletedDocuments, deletedChunks, promotedDocumentId };
}
