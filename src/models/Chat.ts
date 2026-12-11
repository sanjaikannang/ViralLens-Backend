import { HydratedDocument, Schema, Types, model } from "mongoose";

export interface ICitation {
    n: number;
    chunkId: Types.ObjectId;
    documentId: Types.ObjectId;
    filename: string;
    page: number;
}

export interface IChatMessage {
    role: "user" | "assistant";
    content: string;
    citations: ICitation[];
    refused?: boolean;
    createdAt: Date;
}

export interface IChat {
    sessionId: string;
    userId: Types.ObjectId;
    title: string;
    messages: IChatMessage[];
    createdAt: Date;
    updatedAt: Date;
}

export type ChatDoc = HydratedDocument<IChat>;

const citationSchema = new Schema<ICitation>(
    {
        n: { type: Number, required: true },
        chunkId: { type: Schema.Types.ObjectId, ref: "Chunk", required: true },
        documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
        filename: { type: String, required: true },
        page: { type: Number, required: true },
    },
    { _id: false }
);

const messageSchema = new Schema<IChatMessage>(
    {
        role: { type: String, enum: ["user", "assistant"], required: true },
        content: { type: String, required: true },
        citations: { type: [citationSchema], default: [] },
        refused: { type: Boolean },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);

const chatSchema = new Schema<IChat>(
    {
        sessionId: { type: String, required: true, unique: true }, // uuid v4
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        title: { type: String, default: "New chat" },
        messages: { type: [messageSchema], default: [] },
    },
    { timestamps: true }
);

chatSchema.index({ userId: 1, updatedAt: -1 });

export const Chat = model<IChat>("Chat", chatSchema);
