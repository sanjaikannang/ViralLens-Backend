import { requireAuth } from "../middleware/requireAuth";
import type { RouteDefinition } from "../types/route.types";
import * as authController from "../controllers/auth.controller";

export const authRoutes: RouteDefinition[] = [
    { method: "post", path: "/register", handlers: [authController.register] },
    { method: "post", path: "/login", handlers: [authController.login] },
    { method: "post", path: "/refresh", handlers: [authController.refresh] },
    { method: "post", path: "/logout", handlers: [authController.logout] },
    { method: "get", path: "/me", handlers: [requireAuth, authController.me] },
];