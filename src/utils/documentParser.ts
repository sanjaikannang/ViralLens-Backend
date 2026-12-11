import path from "path";
import { pathToFileURL } from "url";
import { RAG } from "../config/constants";
import { AppError } from "../errors/AppError";
import type { ChunkType } from "../models/Chunk";

export interface ParsedChunk {
    chunkIndex: number;
    page: number;
    type: ChunkType;
    text: string;
}

export interface ParsedDocument {
    pageCount: number;
    chunks: ParsedChunk[];
}

interface TextCell {
    x: number;
    endX: number;
    text: string;
}

interface VisualRow {
    y: number;
    cells: string[];
    rawText: string;
}

interface PageBlock {
    page: number;
    type: ChunkType;
    text: string;
}

interface PdfTextItem {
    str: string;
    transform: number[];
    width: number;
    height: number;
}

interface PdfJsModule {
    GlobalWorkerOptions?: { workerSrc: string };
    getDocument: (params: Record<string, unknown>) => {
        promise: Promise<{
            numPages: number;
            getPage: (pageNumber: number) => Promise<{
                getTextContent: () => Promise<{ items: unknown[] }>;
            }>;
            destroy?: () => Promise<void>;
        }>;
    };
}

let pdfJsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfJs(): Promise<PdfJsModule> {
    if (!pdfJsPromise) {
        pdfJsPromise = (async () => {
            // Dynamic import preserved at runtime even under CommonJS output.
            const importer = new Function("specifier", "return import(specifier)") as (
                specifier: string
            ) => Promise<PdfJsModule>;
            const pdfjs = await importer("pdfjs-dist/legacy/build/pdf.mjs");
            if (pdfjs.GlobalWorkerOptions) {
                const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
                pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
            }
            return pdfjs;
        })();
    }
    return pdfJsPromise;
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
    return (
        typeof item === "object" &&
        item !== null &&
        "str" in item &&
        typeof (item as { str: unknown }).str === "string" &&
        "transform" in item &&
        Array.isArray((item as { transform: unknown }).transform)
    );
}

/** Groups positioned PDF text items into visual rows and column-separated cells. */
function extractVisualRows(rawItems: unknown[]): VisualRow[] {
    const items = rawItems
        .filter(isPdfTextItem)
        .filter((item) => item.str.trim().length > 0)
        .map((item) => {
            const x = item.transform[4] ?? 0;
            const y = item.transform[5] ?? 0;
            const width = Math.max(item.width ?? 0, 0);
            const height = Math.abs(item.height || item.transform[0] || 10);
            return { str: item.str.trim(), x, y, width, height };
        });

    if (items.length === 0) return [];

    // Sort top-to-bottom (descending Y), then left-to-right (ascending X).
    items.sort((a, b) => {
        if (Math.abs(a.y - b.y) > 3) return b.y - a.y;
        return a.x - b.x;
    });

    const lines: (typeof items)[] = [];
    for (const item of items) {
        const lastLine = lines[lines.length - 1];
        if (!lastLine || Math.abs(lastLine[0].y - item.y) > 3.5) {
            lines.push([item]);
        } else {
            lastLine.push(item);
        }
    }

    return lines.map((line) => {
        line.sort((a, b) => a.x - b.x);
        const cells: TextCell[] = [];

        for (const item of line) {
            const prev = cells[cells.length - 1];
            const colGapThreshold = Math.max(14, item.height * 1.35);
            if (!prev) {
                cells.push({ x: item.x, endX: item.x + item.width, text: item.str });
                continue;
            }
            const gap = item.x - prev.endX;
            if (gap >= colGapThreshold) {
                cells.push({ x: item.x, endX: item.x + item.width, text: item.str });
            } else {
                const separator = gap > 1.5 ? " " : "";
                prev.text = `${prev.text}${separator}${item.str}`;
                prev.endX = Math.max(prev.endX, item.x + item.width);
            }
        }

        const cleanCells = cells.map((c) => c.text.replace(/\s+/g, " ").trim()).filter(Boolean);
        return {
            y: line[0].y,
            cells: cleanCells,
            rawText: cleanCells.join(" "),
        };
    });
}

function formatMarkdownRow(cells: string[], columnCount: number): string {
    const padded = Array.from({ length: columnCount }, (_, idx) =>
        (cells[idx] ?? "").replace(/\|/g, "\\|").trim()
    );
    return `| ${padded.join(" | ")} |`;
}

function rowsToMarkdownTable(rows: string[][]): string {
    if (rows.length === 0) return "";
    const columnCount = Math.max(...rows.map((r) => r.length));
    const header = formatMarkdownRow(rows[0], columnCount);
    const divider = `| ${Array.from({ length: columnCount }, () => "---").join(" | ")} |`;
    const body = rows.slice(1).map((r) => formatMarkdownRow(r, columnCount));
    return [header, divider, ...body].join("\n");
}

function splitRowsIntoBlocks(page: number, rows: VisualRow[]): PageBlock[] {
    const blocks: PageBlock[] = [];
    let textBuffer: string[] = [];
    let tableBuffer: string[][] = [];

    const flushText = () => {
        const joined = textBuffer.join("\n").trim();
        if (joined) blocks.push({ page, type: "text", text: joined });
        textBuffer = [];
    };

    const flushTable = () => {
        if (tableBuffer.length >= 2) {
            blocks.push({ page, type: "table", text: rowsToMarkdownTable(tableBuffer) });
        } else if (tableBuffer.length === 1) {
            blocks.push({ page, type: "text", text: tableBuffer[0].join(" ") });
        }
        tableBuffer = [];
    };

    for (const row of rows) {
        const isTabularRow = row.cells.length >= 2;
        if (isTabularRow) {
            flushText();
            tableBuffer.push(row.cells);
        } else {
            flushTable();
            if (row.rawText) textBuffer.push(row.rawText);
        }
    }

    flushTable();
    flushText();
    return blocks;
}

function chunkTextBlock(text: string, maxChars: number, overlapChars: number): string[] {
    const normalized = text.replace(/\r\n/g, "\n").trim();
    if (!normalized) return [];
    if (normalized.length <= maxChars) return [normalized];

    const chunks: string[] = [];
    let start = 0;

    while (start < normalized.length) {
        let end = Math.min(start + maxChars, normalized.length);
        if (end < normalized.length) {
            const slice = normalized.slice(start, end);
            const breakPoints = [
                slice.lastIndexOf("\n\n"),
                slice.lastIndexOf(". "),
                slice.lastIndexOf("\n"),
                slice.lastIndexOf(" "),
            ];
            const bestBreak = breakPoints.find((idx) => idx > maxChars * 0.45);
            if (bestBreak !== undefined) {
                end = start + bestBreak + 1;
            }
        }

        const chunk = normalized.slice(start, end).trim();
        if (chunk) chunks.push(chunk);
        if (end >= normalized.length) break;
        start = Math.max(end - overlapChars, start + 1);
    }

    return chunks;
}

/** Splits large Markdown tables on row boundaries while repeating the header row on every chunk. */
function chunkTableBlock(markdownTable: string, maxChars: number): string[] {
    const lines = markdownTable
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

    if (lines.length <= 2 || markdownTable.length <= maxChars) {
        return lines.length > 0 ? [lines.join("\n")] : [];
    }

    const header = lines[0];
    const divider = lines[1];
    const headerBlock = `${header}\n${divider}`;
    const bodyRows = lines.slice(2);

    const chunks: string[] = [];
    let currentRows: string[] = [];
    let currentLength = headerBlock.length;

    for (const row of bodyRows) {
        const nextLength = currentLength + 1 + row.length;
        if (currentRows.length > 0 && nextLength > maxChars) {
            chunks.push([headerBlock, ...currentRows].join("\n"));
            currentRows = [row];
            currentLength = headerBlock.length + 1 + row.length;
        } else {
            currentRows.push(row);
            currentLength = nextLength;
        }
    }

    if (currentRows.length > 0) {
        chunks.push([headerBlock, ...currentRows].join("\n"));
    }

    return chunks;
}

function parseCsvLine(line: string): string[] {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === "," && !inQuotes) {
            cells.push(current.trim());
            current = "";
        } else {
            current += ch;
        }
    }
    cells.push(current.trim());
    return cells;
}

function parsePlainTextOrMarkdown(content: string): PageBlock[] {
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const blocks: PageBlock[] = [];
    let textLines: string[] = [];
    let mdTableLines: string[] = [];

    const flushText = () => {
        const joined = textLines.join("\n").trim();
        if (joined) blocks.push({ page: 1, type: "text", text: joined });
        textLines = [];
    };

    const flushMdTable = () => {
        if (mdTableLines.length >= 2) {
            blocks.push({ page: 1, type: "table", text: mdTableLines.join("\n") });
        } else {
            textLines.push(...mdTableLines);
        }
        mdTableLines = [];
    };

    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2) {
            flushText();
            mdTableLines.push(trimmed);
        } else {
            flushMdTable();
            textLines.push(line);
        }
    }

    flushMdTable();
    flushText();
    return blocks;
}

async function parsePdf(buffer: Buffer): Promise<{ pageCount: number; blocks: PageBlock[] }> {
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
        disableFontFace: true,
        isEvalSupported: false,
        verbosity: 0,
    });

    const pdf = await loadingTask.promise;
    try {
        const blocks: PageBlock[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            const page = await pdf.getPage(pageNumber);
            const textContent = await page.getTextContent();
            const rows = extractVisualRows(textContent.items);
            blocks.push(...splitRowsIntoBlocks(pageNumber, rows));
        }
        return { pageCount: pdf.numPages, blocks };
    } finally {
        await pdf.destroy?.();
    }
}

function blocksToChunks(blocks: PageBlock[]): ParsedChunk[] {
    const chunks: ParsedChunk[] = [];
    let chunkIndex = 0;

    for (const block of blocks) {
        const pieces =
            block.type === "table"
                ? chunkTableBlock(block.text, RAG.TABLE_CHUNK_MAX_CHARS)
                : chunkTextBlock(block.text, RAG.TEXT_CHUNK_MAX_CHARS, RAG.TEXT_CHUNK_OVERLAP_CHARS);

        for (const text of pieces) {
            chunks.push({
                chunkIndex,
                page: block.page,
                type: block.type,
                text,
            });
            chunkIndex += 1;
        }
    }

    return chunks;
}

export async function parseDocumentBuffer(filename: string, buffer: Buffer): Promise<ParsedDocument> {
    const ext = path.extname(filename).toLowerCase();

    if (ext === ".pdf") {
        const { pageCount, blocks } = await parsePdf(buffer);
        const chunks = blocksToChunks(blocks);
        if (chunks.length === 0) {
            throw AppError.badRequest(
                "No extractable text was found in this PDF (scanned image-only PDFs are not supported yet)",
                "empty_document"
            );
        }
        return { pageCount, chunks };
    }

    if (ext === ".csv") {
        const raw = buffer.toString("utf8").trim();
        const rows = raw
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .map(parseCsvLine);
        if (rows.length === 0) {
            throw AppError.badRequest("CSV file is empty", "empty_document");
        }
        const markdown = rowsToMarkdownTable(rows);
        const chunks = blocksToChunks([{ page: 1, type: "table", text: markdown }]);
        return { pageCount: 1, chunks };
    }

    if (ext === ".txt" || ext === ".md") {
        const raw = buffer.toString("utf8").trim();
        if (!raw) {
            throw AppError.badRequest("Document is empty", "empty_document");
        }
        const blocks = parsePlainTextOrMarkdown(raw);
        const chunks = blocksToChunks(blocks);
        return { pageCount: 1, chunks };
    }

    throw AppError.badRequest(
        `Unsupported file type "${ext}". Allowed: .pdf, .txt, .md, .csv`,
        "unsupported_file_type"
    );
}
