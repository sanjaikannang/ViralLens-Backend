import { Types } from "mongoose";
import { toAppError } from "../errors/AppError";
import { Chat, type ChatDoc, type ICitation } from "../models/Chat";

export interface NewChatMessageInput {
    role: "user" | "assistant";
    content: string;
    citations: ICitation[];
    refused?: boolean;
}

export async function createChat(
    userId: string,
    sessionId: string,
    title = "New chat"
): Promise<ChatDoc> {
    try {
        return await Chat.create({
            userId: new Types.ObjectId(userId),
            sessionId,
            title,
            messages: [],
        });
    } catch (error) {
        throw toAppError(error, "Failed to create chat session");
    }
}

export async function listChatsForUser(userId: string): Promise<ChatDoc[]> {
    try {
        return await Chat.find({ userId: new Types.ObjectId(userId) })
            .select("sessionId title createdAt updatedAt")
            .sort({ updatedAt: -1 });
    } catch (error) {
        throw toAppError(error, "Failed to list chat sessions");
    }
}

export async function findChatBySessionForUser(
    userId: string,
    sessionId: string
): Promise<ChatDoc | null> {
    try {
        return await Chat.findOne({
            userId: new Types.ObjectId(userId),
            sessionId,
        });
    } catch (error) {
        throw toAppError(error, "Failed to look up chat session");
    }
}

export async function appendMessages(params: {
    userId: string;
    sessionId: string;
    messages: NewChatMessageInput[];
    title?: string;
}): Promise<ChatDoc | null> {
    try {
        const update: Record<string, unknown> = {
            $push: { messages: { $each: params.messages } },
        };
        if (params.title) {
            update.$set = { title: params.title };
        }
        return await Chat.findOneAndUpdate(
            { userId: new Types.ObjectId(params.userId), sessionId: params.sessionId },
            update,
            { new: true }
        );
    } catch (error) {
        throw toAppError(error, "Failed to save chat messages");
    }
}

export async function deleteChatForUser(userId: string, sessionId: string): Promise<number> {
    try {
        const result = await Chat.deleteOne({
            userId: new Types.ObjectId(userId),
            sessionId,
        });
        return result.deletedCount;
    } catch (error) {
        throw toAppError(error, "Failed to delete chat session");
    }
}
