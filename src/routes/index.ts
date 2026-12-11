import { Router } from "express";
import { authRoutes } from "./auth.routes";
import { healthRoutes } from "./health.routes";
import type { RouteDefinition } from "../types/route.types";

interface RouteModule {
    basePath: string;
    routes: RouteDefinition[];
}

// To add a feature later (documents, chat), add one line here.
const routeModules: RouteModule[] = [
    { basePath: "/api/health", routes: healthRoutes },
    { basePath: "/api/auth", routes: authRoutes },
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