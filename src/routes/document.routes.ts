import { requireAuth } from "../middleware/requireAuth";
import { uploadSingleDocument } from "../middleware/upload";
import type { RouteDefinition } from "../types/route.types";
import * as documentController from "../controllers/document.controller";

export const documentRoutes: RouteDefinition[] = [
    {
        method: "post",
        path: "/",
        handlers: [requireAuth, uploadSingleDocument, documentController.upload],
    },
    { method: "get", path: "/", handlers: [requireAuth, documentController.list] },
    { method: "get", path: "/:id", handlers: [requireAuth, documentController.getById] },
    {
        method: "get",
        path: "/:id/chunks/:chunkId",
        handlers: [requireAuth, documentController.getChunk],
    },
    {
        method: "post",
        path: "/:id/activate",
        handlers: [requireAuth, documentController.activate],
    },
    { method: "delete", path: "/:id", handlers: [requireAuth, documentController.remove] },
];
