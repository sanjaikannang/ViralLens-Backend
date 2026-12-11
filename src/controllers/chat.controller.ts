import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { sendSuccess } from "../utils/response";
import { validate } from "../utils/validate";
import {
    askQuestionSchema,
    createChatSchema,
    sessionIdParamSchema,
} from "../schemas/chat.schema";
import * as chatService from "../services/chat.service";

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const body = validate(createChatSchema, req.body ?? {});
        const chat = await chatService.createChat(req.userId, body.title);
        sendSuccess(res, { chat }, 201);
    } catch (error) {
        next(error);
    }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const chats = await chatService.listChats(req.userId);
        sendSuccess(res, { chats });
    } catch (error) {
        next(error);
    }
}

export async function getBySession(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { sessionId } = validate(sessionIdParamSchema, req.params);
        const chat = await chatService.getChat(req.userId, sessionId);
        sendSuccess(res, { chat });
    } catch (error) {
        next(error);
    }
}

export async function ask(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { sessionId } = validate(sessionIdParamSchema, req.params);
        const body = validate(askQuestionSchema, req.body);
        const result = await chatService.askQuestion({
            userId: req.userId,
            sessionId,
            question: body.question,
            documentIds: body.documentIds,
        });
        sendSuccess(res, result);
    } catch (error) {
        next(error);
    }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { sessionId } = validate(sessionIdParamSchema, req.params);
        await chatService.deleteChat(req.userId, sessionId);
        sendSuccess(res, { ok: true });
    } catch (error) {
        next(error);
    }
}
