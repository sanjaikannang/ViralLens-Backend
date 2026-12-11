import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { sendSuccess } from "../utils/response";
import { validate } from "../utils/validate";
import {
    chunkIdParamSchema,
    deleteDocumentQuerySchema,
    documentIdParamSchema,
    listDocumentsQuerySchema,
    uploadDocumentBodySchema,
} from "../schemas/document.schema";
import * as documentService from "../services/document.service";

export async function upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        if (!req.file) {
            throw AppError.badRequest("A file field named 'file' is required", "file_required");
        }
        const body = validate(uploadDocumentBodySchema, req.body ?? {});
        const document = await documentService.uploadDocument({
            userId: req.userId,
            file: req.file,
            groupId: body.groupId,
        });
        sendSuccess(res, { document }, 201);
    } catch (error) {
        next(error);
    }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const query = validate(listDocumentsQuerySchema, req.query);
        const documents = await documentService.listDocuments(req.userId, query.includeHistory);
        sendSuccess(res, { documents });
    } catch (error) {
        next(error);
    }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { id } = validate(documentIdParamSchema, req.params);
        const details = await documentService.getDocumentDetails(req.userId, id);
        sendSuccess(res, details);
    } catch (error) {
        next(error);
    }
}

export async function getChunk(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { id, chunkId } = validate(chunkIdParamSchema, req.params);
        const chunk = await documentService.getDocumentChunk(req.userId, id, chunkId);
        sendSuccess(res, { chunk });
    } catch (error) {
        next(error);
    }
}

export async function activate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { id } = validate(documentIdParamSchema, req.params);
        const document = await documentService.activateDocumentVersion(req.userId, id);
        sendSuccess(res, { document });
    } catch (error) {
        next(error);
    }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) throw AppError.unauthorized();
        const { id } = validate(documentIdParamSchema, req.params);
        const { scope } = validate(deleteDocumentQuerySchema, req.query);
        const result = await documentService.deleteDocument(req.userId, id, scope);
        sendSuccess(res, { ok: true, ...result });
    } catch (error) {
        next(error);
    }
}
