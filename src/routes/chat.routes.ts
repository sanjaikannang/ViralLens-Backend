import { requireAuth } from "../middleware/requireAuth";
import type { RouteDefinition } from "../types/route.types";
import * as chatController from "../controllers/chat.controller";

export const chatRoutes: RouteDefinition[] = [
    { method: "post", path: "/", handlers: [requireAuth, chatController.create] },
    { method: "get", path: "/", handlers: [requireAuth, chatController.list] },
    { method: "get", path: "/:sessionId", handlers: [requireAuth, chatController.getBySession] },
    {
        method: "post",
        path: "/:sessionId/messages",
        handlers: [requireAuth, chatController.ask],
    },
    { method: "delete", path: "/:sessionId", handlers: [requireAuth, chatController.remove] },
];
