import { Router } from "express";
import { authRoutes } from "./auth.routes";
import { chatRoutes } from "./chat.routes";
import { documentRoutes } from "./document.routes";
import { healthRoutes } from "./health.routes";
import type { RouteDefinition } from "../types/route.types";

interface RouteModule {
    basePath: string;
    routes: RouteDefinition[];
}

const routeModules: RouteModule[] = [
    { basePath: "/api/health", routes: healthRoutes },
    { basePath: "/api/auth", routes: authRoutes },
    { basePath: "/api/documents", routes: documentRoutes },
    { basePath: "/api/chats", routes: chatRoutes },
];

export function buildApiRouter(): Router {
    const router = Router();
    for (const { basePath, routes } of routeModules) {
        for (const route of routes) {
            router[route.method](`${basePath}${route.path}`, ...route.handlers);
        }
    }
    return router;
}

export function listEndpoints(): { method: string; path: string }[] {
    return routeModules.flatMap(({ basePath, routes }) =>
        routes.map((route) => ({
            method: route.method.toUpperCase(),
            path: `${basePath}${route.path}`,
        }))
    );
}
