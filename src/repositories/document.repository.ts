import { Types } from "mongoose";
import { toAppError } from "../errors/AppError";
import { DocumentModel, type DocumentDoc } from "../models/DocumentModel";

export interface CreateDocumentInput {
    userId: string;
    groupId: string;
    version: number;
    filename: string;
    mimeType: string;
    sizeBytes: number;
}

export async function createDocument(input: CreateDocumentInput): Promise<DocumentDoc> {
    try {
        return await DocumentModel.create({
            userId: new Types.ObjectId(input.userId),
            groupId: new Types.ObjectId(input.groupId),
            version: input.version,
            isActive: false,
            filename: input.filename,
            mimeType: input.mimeType,
            sizeBytes: input.sizeBytes,
            status: "processing",
        });
    } catch (error) {
        throw toAppError(error, "Failed to create document record");
    }
}

export async function findLatestInGroup(
    userId: string,
    groupId: string
): Promise<DocumentDoc | null> {
    try {
        return await DocumentModel.findOne({
            userId: new Types.ObjectId(userId),
            groupId: new Types.ObjectId(groupId),
        }).sort({ version: -1 });
    } catch (error) {
        throw toAppError(error, "Failed to look up document group");
    }
}

export async function findByIdForUser(
    userId: string,
    documentId: string
): Promise<DocumentDoc | null> {
    try {
        return await DocumentModel.findOne({
            _id: new Types.ObjectId(documentId),
            userId: new Types.ObjectId(userId),
        });
    } catch (error) {
        throw toAppError(error, "Failed to look up document");
    }
}

export async function findActiveByIdsForUser(
    userId: string,
    documentIds: string[]
): Promise<DocumentDoc[]> {
    try {
        return await DocumentModel.find({
            _id: { $in: documentIds.map((id) => new Types.ObjectId(id)) },
            userId: new Types.ObjectId(userId),
            isActive: true,
            status: "ready",
        });
    } catch (error) {
        throw toAppError(error, "Failed to verify selected documents");
    }
}

export async function listByUser(
    userId: string,
    includeHistory: boolean
): Promise<DocumentDoc[]> {
    try {
        const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
        if (!includeHistory) {
            filter.isActive = true;
        }
        return await DocumentModel.find(filter).sort({ createdAt: -1, version: -1 });
    } catch (error) {
        throw toAppError(error, "Failed to list documents");
    }
}

export async function listVersionsByGroup(
    userId: string,
    groupId: string
): Promise<DocumentDoc[]> {
    try {
        return await DocumentModel.find({
            userId: new Types.ObjectId(userId),
            groupId: new Types.ObjectId(groupId),
        }).sort({ version: -1 });
    } catch (error) {
        throw toAppError(error, "Failed to list document versions");
    }
}

export async function markDocumentReadyAndActivate(params: {
    userId: string;
    groupId: string;
    documentId: string;
    pageCount: number;
    chunkCount: number;
    summary?: string;
    suggestedQuestions: string[];
}): Promise<DocumentDoc | null> {
    try {
        const userObjectId = new Types.ObjectId(params.userId);
        const groupObjectId = new Types.ObjectId(params.groupId);
        const docObjectId = new Types.ObjectId(params.documentId);

        await DocumentModel.updateMany(
            { userId: userObjectId, groupId: groupObjectId, _id: { $ne: docObjectId } },
            { $set: { isActive: false } }
        );

        return await DocumentModel.findOneAndUpdate(
            { _id: docObjectId, userId: userObjectId },
            {
                $set: {
                    isActive: true,
                    status: "ready",
                    pageCount: params.pageCount,
                    chunkCount: params.chunkCount,
                    summary: params.summary,
                    suggestedQuestions: params.suggestedQuestions,
                    error: undefined,
                },
            },
            { new: true }
        );
    } catch (error) {
        throw toAppError(error, "Failed to activate document");
    }
}

export async function activateExistingVersion(
    userId: string,
    groupId: string,
    documentId: string
): Promise<DocumentDoc | null> {
    try {
        const userObjectId = new Types.ObjectId(userId);
        const groupObjectId = new Types.ObjectId(groupId);
        const docObjectId = new Types.ObjectId(documentId);

        await DocumentModel.updateMany(
            { userId: userObjectId, groupId: groupObjectId, _id: { $ne: docObjectId } },
            { $set: { isActive: false } }
        );

        return await DocumentModel.findOneAndUpdate(
            { _id: docObjectId, userId: userObjectId, status: "ready" },
            { $set: { isActive: true } },
            { new: true }
        );
    } catch (error) {
        throw toAppError(error, "Failed to switch active document version");
    }
}

export async function markDocumentFailed(documentId: string, errorMessage: string): Promise<void> {
    try {
        await DocumentModel.updateOne(
            { _id: new Types.ObjectId(documentId) },
            { $set: { status: "failed", isActive: false, error: errorMessage } }
        );
    } catch (error) {
        throw toAppError(error, "Failed to update document status");
    }
}

export async function deleteByIdForUser(userId: string, documentId: string): Promise<number> {
    try {
        const result = await DocumentModel.deleteOne({
            _id: new Types.ObjectId(documentId),
            userId: new Types.ObjectId(userId),
        });
        return result.deletedCount;
    } catch (error) {
        throw toAppError(error, "Failed to delete document");
    }
}

export async function deleteGroupForUser(userId: string, groupId: string): Promise<number> {
    try {
        const result = await DocumentModel.deleteMany({
            userId: new Types.ObjectId(userId),
            groupId: new Types.ObjectId(groupId),
        });
        return result.deletedCount;
    } catch (error) {
        throw toAppError(error, "Failed to delete document group");
    }
}
