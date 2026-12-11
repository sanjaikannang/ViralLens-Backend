type Level = "info" | "warn" | "error";

function write(level: Level, message: string, detail?: unknown): void {
    const prefix = `[${new Date().toISOString()}] [${level.toUpperCase()}]`;
    if (detail === undefined) console[level](`${prefix} ${message}`);
    else console[level](`${prefix} ${message}`, detail);
}

export const logger = {
    info: (message: string, detail?: unknown) => write("info", message, detail),
    warn: (message: string, detail?: unknown) => write("warn", message, detail),
    error: (message: string, detail?: unknown) => write("error", message, detail),
};