import { HydratedDocument, Schema, Types, model } from "mongoose";

export type DocumentStatus = "processing" | "ready" | "failed";

export interface IDocument {
    userId: Types.ObjectId;
    groupId: Types.ObjectId;
    version: number;
    isActive: boolean;
    filename: string;
    mimeType?: string;
    sizeBytes?: number;
    pageCount?: number;
    status: DocumentStatus;
    error?: string;
    chunkCount: number;
    summary?: string;
    suggestedQuestions: string[];
    createdAt: Date;
}

export type DocumentDoc = HydratedDocument<IDocument>;

const documentSchema = new Schema<IDocument>(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        groupId: { type: Schema.Types.ObjectId, required: true },
        version: { type: Number, default: 1 },
        isActive: { type: Boolean, default: false },
        filename: { type: String, required: true },
        mimeType: { type: String },
        sizeBytes: { type: Number },
        pageCount: { type: Number },
        status: { type: String, enum: ["processing", "ready", "failed"], default: "processing" },
        error: { type: String },
        chunkCount: { type: Number, default: 0 },
        summary: { type: String },
        suggestedQuestions: { type: [String], default: [] },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);

documentSchema.index({ userId: 1, groupId: 1, version: 1 });
documentSchema.index({ userId: 1, isActive: 1, createdAt: -1 });

export const DocumentModel = model<IDocument>("Document", documentSchema);
