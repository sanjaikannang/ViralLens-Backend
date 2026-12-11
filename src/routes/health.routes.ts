import { getHealth } from "../controllers/health.controller";
import type { RouteDefinition } from "../types/route.types";

export const healthRoutes: RouteDefinition[] = [{ method: "get", path: "", handlers: [getHealth] }];