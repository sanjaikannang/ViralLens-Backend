import dns from "dns";
import mongoose from "mongoose";
import { env } from "../config/env";
import { logger } from "../utils/logger";

// Some networks cannot resolve MongoDB's SRV records. Public DNS avoids that.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

export async function connectDb(): Promise<void> {
    try {
        mongoose.connection.on("error", (error) => logger.error("MongoDB connection error", error));
        await mongoose.connect(env.MONGODB_URI);
        logger.info("MongoDB connected");
    } catch (error) {
        logger.error("MongoDB connection failed", error);
        throw error;
    }
}

export async function disconnectDb(): Promise<void> {
    try {
        await mongoose.disconnect();
        logger.info("MongoDB disconnected");
    } catch (error) {
        logger.error("MongoDB disconnect failed", error);
    }
}