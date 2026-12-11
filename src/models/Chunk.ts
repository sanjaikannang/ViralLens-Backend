import { HydratedDocument, Schema, Types, model } from "mongoose";

export type ChunkType = "text" | "table";

export interface IChunk {
    userId: Types.ObjectId;
    documentId: Types.ObjectId;
    groupId: Types.ObjectId;
    isActive: boolean;
    filename: string;
    chunkIndex: number;
    page: number;
    type: ChunkType;
    text: string;
    embedding: number[];
    embeddingModel: string;
}

export type ChunkDoc = HydratedDocument<IChunk>;

const chunkSchema = new Schema<IChunk>({
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
    groupId: { type: Schema.Types.ObjectId, required: true },
    isActive: { type: Boolean, default: false },
    filename: { type: String, required: true },
    chunkIndex: { type: Number, required: true },
    page: { type: Number, default: 1 },
    type: { type: String, enum: ["text", "table"], default: "text" },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true },
    embeddingModel: { type: String, required: true },
});

chunkSchema.index({ userId: 1, documentId: 1, chunkIndex: 1 });
chunkSchema.index({ userId: 1, isActive: 1 });

export const Chunk = model<IChunk>("Chunk", chunkSchema);
