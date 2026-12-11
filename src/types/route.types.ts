import type { RequestHandler } from "express";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

export interface RouteDefinition {
    method: HttpMethod;
    path: string;
    handlers: RequestHandler[]; // middleware first, controller last
}