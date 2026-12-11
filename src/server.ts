import type { Server } from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { listEndpoints } from "./routes";
import { logger } from "./utils/logger";
import { connectDb, disconnectDb } from "./db/connect";

function printEndpoints(): void {
  const baseUrl = `http://localhost:${env.PORT}`;
  console.table(listEndpoints().map(({ method, path }) => ({ Method: method, URL: `${baseUrl}${path}` })));
}

function registerShutdownHandlers(server: Server): void {
  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

async function bootstrap(): Promise<void> {
  await connectDb();
  const server = createApp().listen(env.PORT, () => {
    logger.info(`API listening on port ${env.PORT}`);
    printEndpoints();
  });
  registerShutdownHandlers(server);
}

process.on("unhandledRejection", (reason) => logger.error("Unhandled promise rejection", reason));

bootstrap().catch((error) => {
  logger.error("Failed to start", error);
  process.exit(1);
});