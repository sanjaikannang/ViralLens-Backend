import cookieParser from "cookie-parser";
import { buildApiRouter } from "./routes";
import { notFound } from "./middleware/notFound";
import express, { type Express } from "express";
import { errorHandler } from "./middleware/errorHandler";

export function createApp(): Express {
  const app = express();

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.use(buildApiRouter());

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
