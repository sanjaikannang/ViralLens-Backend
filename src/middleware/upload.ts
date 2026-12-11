import path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";
import { UPLOAD } from "../config/constants";
import { AppError } from "../errors/AppError";

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: UPLOAD.MAX_FILE_SIZE_BYTES,
        files: 1,
    },
    fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!UPLOAD.ALLOWED_EXTENSIONS.includes(ext as (typeof UPLOAD.ALLOWED_EXTENSIONS)[number])) {
            cb(
                AppError.badRequest(
                    `Unsupported file type "${ext || "unknown"}". Allowed: ${UPLOAD.ALLOWED_EXTENSIONS.join(", ")}`,
                    "unsupported_file_type"
                )
            );
            return;
        }
        cb(null, true);
    },
}).single("file");

export function uploadSingleDocument(req: Request, res: Response, next: NextFunction): void {
    upload(req, res, (error: unknown) => {
        if (!error) {
            next();
            return;
        }
        if (error instanceof AppError) {
            next(error);
            return;
        }
        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                next(
                    new AppError(
                        413,
                        "file_too_large",
                        `File exceeds maximum size of ${UPLOAD.MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB`
                    )
                );
                return;
            }
            next(AppError.badRequest(error.message, "upload_error"));
            return;
        }
        next(error);
    });
}
