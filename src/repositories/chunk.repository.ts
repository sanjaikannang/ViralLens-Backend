import { Types } from "mongoose";
import { env } from "../config/env";
import { RAG } from "../config/constants";
import { toAppError } from "../errors/AppError";
import { Chunk, type ChunkDoc, type ChunkType } from "../models/Chunk";

export interface InsertChunkInput {
    userId: string;
    documentId: string;
    groupId: string;
    filename: string;
    chunkIndex: number;
    page: number;
    type: ChunkType;
    text: string;
    embedding: number[];
    embeddingModel: string;
}

export interface VectorSearchHit {
    _id: Types.ObjectId;
    documentId: Types.ObjectId;
    filename: string;
    chunkIndex: number;
    page: number;
    type: ChunkType;
    text: string;
    score: number;
}

export async function insertChunks(chunks: InsertChunkInput[]): Promise<void> {
    if (chunks.length === 0) return;
    try {
        await Chunk.insertMany(
            chunks.map((c) => ({
                userId: new Types.ObjectId(c.userId),
                documentId: new Types.ObjectId(c.documentId),
                groupId: new Types.ObjectId(c.groupId),
                isActive: false,
                filename: c.filename,
                chunkIndex: c.chunkIndex,
                page: c.page,
                type: c.type,
                text: c.text,
                embedding: c.embedding,
                embeddingModel: c.embeddingModel,
            }))
        );
    } catch (error) {
        throw toAppError(error, "Failed to store document chunks");
    }
}

export async function activateDocumentChunks(
    userId: string,
    groupId: string,
    documentId: string
): Promise<void> {
    try {
        const userObjectId = new Types.ObjectId(userId);
        const groupObjectId = new Types.ObjectId(groupId);
        const docObjectId = new Types.ObjectId(documentId);

        await Chunk.updateMany(
            { userId: userObjectId, groupId: groupObjectId, documentId: { $ne: docObjectId } },
            { $set: { isActive: false } }
        );
        await Chunk.updateMany(
            { userId: userObjectId, documentId: docObjectId },
            { $set: { isActive: true } }
        );
    } catch (error) {
        throw toAppError(error, "Failed to activate document chunks");
    }
}

export async function findChunkByIdForUser(
    userId: string,
    documentId: string,
    chunkId: string
): Promise<ChunkDoc | null> {
    try {
        return await Chunk.findOne({
            _id: new Types.ObjectId(chunkId),
            documentId: new Types.ObjectId(documentId),
            userId: new Types.ObjectId(userId),
        }).select("-embedding");
    } catch (error) {
        throw toAppError(error, "Failed to look up chunk");
    }
}

export async function findChunksByIdsForUser(
    userId: string,
    chunkIds: string[]
): Promise<ChunkDoc[]> {
    if (chunkIds.length === 0) return [];
    try {
        return await Chunk.find({
            _id: { $in: chunkIds.map((id) => new Types.ObjectId(id)) },
            userId: new Types.ObjectId(userId),
        }).select("-embedding");
    } catch (error) {
        throw toAppError(error, "Failed to look up cited chunks");
    }
}

export async function deleteByDocumentForUser(
    userId: string,
    documentId: string
): Promise<number> {
    try {
        const result = await Chunk.deleteMany({
            userId: new Types.ObjectId(userId),
            documentId: new Types.ObjectId(documentId),
        });
        return result.deletedCount;
    } catch (error) {
        throw toAppError(error, "Failed to delete document chunks");
    }
}

export async function deleteByGroupForUser(userId: string, groupId: string): Promise<number> {
    try {
        const result = await Chunk.deleteMany({
            userId: new Types.ObjectId(userId),
            groupId: new Types.ObjectId(groupId),
        });
        return result.deletedCount;
    } catch (error) {
        throw toAppError(error, "Failed to delete document group chunks");
    }
}

export async function countActiveChunksForUser(
    userId: string,
    documentIds?: string[]
): Promise<number> {
    try {
        const filter: Record<string, unknown> = {
            userId: new Types.ObjectId(userId),
            isActive: true,
        };
        if (documentIds && documentIds.length > 0) {
            filter.documentId = { $in: documentIds.map((id) => new Types.ObjectId(id)) };
        }
        return await Chunk.countDocuments(filter);
    } catch (error) {
        throw toAppError(error, "Failed to count active chunks");
    }
}

export async function vectorSearchActiveChunks(params: {
    userId: string;
    queryVector: number[];
    documentIds?: string[];
    limit?: number;
}): Promise<VectorSearchHit[]> {
    const limit = params.limit ?? RAG.VECTOR_TOP_K;
    const filter: Record<string, unknown> = {
        userId: { $eq: new Types.ObjectId(params.userId) },
        isActive: { $eq: true },
    };

    if (params.documentIds && params.documentIds.length > 0) {
        filter.documentId = {
            $in: params.documentIds.map((id) => new Types.ObjectId(id)),
        };
    }

    try {
        return await Chunk.aggregate<VectorSearchHit>([
            {
                $vectorSearch: {
                    index: env.ATLAS_VECTOR_INDEX_NAME,
                    path: "embedding",
                    queryVector: params.queryVector,
                    numCandidates: RAG.VECTOR_NUM_CANDIDATES,
                    limit,
                    filter,
                },
            },
            {
                $project: {
                    _id: 1,
                    documentId: 1,
                    filename: 1,
                    chunkIndex: 1,
                    page: 1,
                    type: 1,
                    text: 1,
                    score: { $meta: "vectorSearchScore" },
                },
            },
        ]);
    } catch (error) {
        throw toAppError(error, "Failed to search document vectors in MongoDB Atlas");
    }
}
