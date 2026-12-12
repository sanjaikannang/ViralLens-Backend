# ViralLens Backend — Chat With Your Documents (RAG API)

TypeScript + Express backend for **ViralLens**, a multi-tenant Retrieval-Augmented Generation (RAG) application where users can sign up, upload private documents (`.pdf`), manage document versions, and ask grounded questions with verifiable page-level citations.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Runtime & Language** | Node.js >= 20, TypeScript | Strict typed API server |
| **Web Framework** | Express 5 (`cors`, `cookie-parser`, `multer`) | REST API, HTTP-only cookie auth, in-memory multipart uploads |
| **Validation** | Zod | Env validation, request body/params/query validation, structured LLM JSON parsing |
| **Database & Vector Search** | MongoDB Atlas + Mongoose | User/document/chat storage + `$vectorSearch` pre-filtered retrieval |
| **PDF & Table Parsing** | `pdfjs-dist` (legacy Node build) | Coordinate-based row/column extraction for PDF tables & prose |
| **Embeddings** | Google Gemini (`gemini-embedding-001`, 768-dim) | `RETRIEVAL_DOCUMENT` & `RETRIEVAL_QUERY` vectors |
| **Answer & Summary Generation** | Google Gemini (`gemini-3.8-flash`) | Document overviews and citation-grounded Q&A with refusal gating |

---

## Project Structure

```text
src/
├── app.ts                      # Express app setup (CORS, JSON limit, cookies, routes, error handler)
├── server.ts                   # DB connection, HTTP listener, graceful shutdown
├── config/
│   ├── constants.ts            # Auth TTLs, upload limits, RAG chunking & threshold constants
│   └── env.ts                  # Zod-validated environment config
├── controllers/                # Request validation & HTTP response formatting
├── db/connect.ts               # Mongoose Atlas connection & DNS SRV handling
├── errors/AppError.ts          # Normalized HTTP error types
├── middleware/
│   ├── requireAuth.ts          # Verifies HTTP-only access_token JWT cookie -> req.userId
│   ├── upload.ts               # Multer memoryStorage upload & file extension/size validation
│   ├── errorHandler.ts         # Maps all errors to { error: { code, message } }
│   └── notFound.ts             # 404 handler
├── models/                     # Mongoose schemas (User, DocumentModel, Chunk, Chat)
├── repositories/               # Data access & MongoDB Atlas $vectorSearch queries
├── routes/                     # Modular route definitions (/api/health, /api/auth, /api/documents, /api/chats)
├── schemas/                    # Zod input schemas
├── services/
│   ├── auth.service.ts         # Register, login, refresh rotation, logout
│   ├── token.service.ts        # JWT access tokens + hashed refresh token sessions
│   ├── document.service.ts     # Upload ingestion, atomic versioning, hard deletion
│   ├── chat.service.ts         # RAG retrieval, keyword re-ranking, citation hydration
│   └── gemini.service.ts       # Batched embeddings, retries, grounded JSON generation
└── utils/
    └── documentParser.ts       # Coordinate-aware PDF table extractor + text/CSV/MD chunker
```

---

## How It Works

### 1. Document Ingestion & Versioning Flow

```mermaid
sequenceDiagram
    actor User
    participant API as Express API
    participant Parser as documentParser (pdfjs-dist)
    participant Gemini as Gemini API
    participant DB as MongoDB Atlas

    User->>API: POST /api/documents (file, optional groupId)
    API->>DB: Create DocumentModel (status="processing", isActive=false, version=N)
    API->>Parser: Extract text & X/Y-aligned Markdown tables by page
    Parser-->>API: Ordered chunks [{ page, type: text|table, text }]
    API->>Gemini: Batch embedDocuments (gemini-embedding-001, 768-dim)
    Gemini-->>API: Embedding vectors
    API->>DB: Insert Chunk records (isActive=false)
    API->>Gemini: generateDocumentOverview (gemini-3.8-flash)
    Gemini-->>API: 2-sentence summary + 3 starter questions
    API->>DB: Flip old version/chunks isActive=false, new version/chunks isActive=true, status="ready"
    API-->>User: 201 { document }
```

### 2. Question Answering (RAG) Flow

```mermaid
sequenceDiagram
    actor User
    participant API as Express API
    participant Gemini as Gemini API
    participant Atlas as MongoDB Atlas ($vectorSearch)

    User->>API: POST /api/chats/:sessionId/messages { question, documentIds? }
    API->>Atlas: Verify session ownership + count active chunks
    API->>Gemini: embedQuery(question) (RETRIEVAL_QUERY, 768-dim)
    Gemini-->>API: Query vector
    API->>Atlas: $vectorSearch pre-filtered by userId & isActive=true (& documentIds)
    Atlas-->>API: Top vector candidates + vectorSearchScore
    alt No hits OR top score < 0.58
        API->>Atlas: Persist user turn + refused assistant turn
        API-->>User: 200 { message: { refused: true, citations: [] } }
    else Sufficient candidate score
        API->>API: Keyword overlap boost + keep top 8 numbered excerpts [1..8]
        API->>Gemini: generateGroundedAnswer (gemini-3.8-flash, JSON mode)
        Gemini-->>API: { answer, refused, citedNumbers }
        API->>API: Validate citedNumbers exist in retrieved chunks
        API->>Atlas: Save messages + verified citations
        API-->>User: 200 { chat, message }
    end
```

---

## Database Collections & Indexes

### 1. `users` ([User.ts](src/models/User.ts))
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary user ID |
| `email` | `String` | Unique, lowercase, trimmed |
| `passwordHash` | `String` | bcrypt hash (cost 12), `select: false` |
| `refreshTokenHash` | `String` | SHA-256 hash of active refresh token, `select: false` |
| `refreshExpiresAt` | `Date` | Refresh session expiration (7 days) |
| `createdAt` | `Date` | Auto-generated timestamp |

### 2. `documents` ([DocumentModel.ts](src/models/DocumentModel.ts))
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Document version ID |
| `userId` | `ObjectId` | Owner (`User` ref) — enforces tenant isolation |
| `groupId` | `ObjectId` | Shared logical ID across versions of the same document |
| `version` | `Number` | Incremental version (`1, 2, 3...`) within `groupId` |
| `isActive` | `Boolean` | `true` only for the currently active version in a group |
| `filename` | `String` | Original uploaded filename |
| `mimeType` | `String` | File MIME type |
| `sizeBytes` | `Number` | File byte size |
| `pageCount` | `Number` | Total pages (`1` for TXT/MD/CSV) |
| `status` | `String` | `"processing"` \| `"ready"` \| `"failed"` |
| `error` | `String` | Error reason if `status === "failed"` |
| `chunkCount` | `Number` | Number of chunks created |
| `summary` | `String` | Auto-generated 2-sentence overview |
| `suggestedQuestions` | `String[]` | Up to 3 starter questions |
| `createdAt` | `Date` | Upload timestamp |

Indexes: `{ userId: 1, groupId: 1, version: 1 }`, `{ userId: 1, isActive: 1, createdAt: -1 }`

### 3. `chunks` ([Chunk.ts](src/models/Chunk.ts))
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Chunk ID |
| `userId` | `ObjectId` | Owner (`User` ref) — used in `$vectorSearch` pre-filter |
| `documentId` | `ObjectId` | Parent `Document` ref |
| `groupId` | `ObjectId` | Parent document group ID |
| `isActive` | `Boolean` | Mirrors active document version — used in `$vectorSearch` pre-filter |
| `filename` | `String` | Original filename for fast citation rendering |
| `chunkIndex` | `Number` | Sequential chunk order inside the document |
| `page` | `Number` | 1-based page number |
| `type` | `String` | `"text"` \| `"table"` |
| `text` | `String` | Prose excerpt or Markdown table |
| `embedding` | `Number[]` | 768-dim Gemini embedding vector |
| `embeddingModel` | `String` | Model identifier (`gemini-embedding-001`) |

Indexes: `{ userId: 1, documentId: 1, chunkIndex: 1 }`, `{ userId: 1, isActive: 1 }`, plus Atlas Vector Search index `chunk_vector_index` ([atlas-vector-index.json](atlas-vector-index.json)).

### 4. `chats` ([Chat.ts](src/models/Chat.ts))
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Mongo document ID |
| `sessionId` | `String` | Unique UUID v4 used in `/api/chats/:sessionId` |
| `userId` | `ObjectId` | Owner (`User` ref) |
| `title` | `String` | Auto-titled from the first user question |
| `messages` | `Array` | `{ role: "user" \| "assistant", content, citations: [{ n, chunkId, documentId, filename, page }], refused?, createdAt }` |
| `createdAt`, `updatedAt` | `Date` | Managed timestamps |

Index: `{ userId: 1, updatedAt: -1 }`

---

## API Reference

All non-2xx responses use a consistent error format:
```json
{ "error": { "code": "string", "message": "string" } }
```

Protected routes require the HTTP-only `access_token` cookie set by login/register.

### Health
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns `{ ok: true }` |

### Auth (`/api/auth`)
| Method | Endpoint | Auth | Request | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `{ email, password }` | `201 { user }` + sets auth cookies |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200 { user }` + sets auth cookies |
| `POST` | `/api/auth/refresh` | Cookie | Uses `refresh_token` cookie | `200 { user }` + rotates cookies |
| `POST` | `/api/auth/logout` | Public | Clears stored refresh token | `200 { ok: true }` + clears cookies |
| `GET` | `/api/auth/me` | Required | — | `200 { user }` |

### Documents (`/api/documents`)
| Method | Endpoint | Auth | Request | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/documents` | Required | `multipart/form-data` (`file`: `.pdf/.txt/.md/.csv`, max 20 MB; optional `groupId` for new version) | `201 { document }` |
| `GET` | `/api/documents` | Required | Query: `?includeHistory=true\|false` | `200 { documents }` |
| `GET` | `/api/documents/:id` | Required | — | `200 { document, versions }` |
| `GET` | `/api/documents/:id/chunks/:chunkId` | Required | — | `200 { chunk }` |
| `POST` | `/api/documents/:id/activate` | Required | — | `200 { document }` |
| `DELETE` | `/api/documents/:id` | Required | Query: `?scope=version\|group` | `200 { ok: true, deletedDocuments, deletedChunks, promotedDocumentId? }` |

### Chats & RAG (`/api/chats`)
| Method | Endpoint | Auth | Request | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/chats` | Required | `{ title? }` | `201 { chat }` |
| `GET` | `/api/chats` | Required | — | `200 { chats }` |
| `GET` | `/api/chats/:sessionId` | Required | — | `200 { chat }` (includes hydrated citations) |
| `POST` | `/api/chats/:sessionId/messages` | Required | `{ question, documentIds? }` | `200 { chat, message }` |
| `DELETE` | `/api/chats/:sessionId` | Required | — | `200 { ok: true }` |

---

## Local Setup & Running

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```env
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<db>?retryWrites=true&w=majority
JWT_ACCESS_SECRET=replace-with-at-least-32-character-secret
CORS_ORIGIN=http://localhost:3000
GEMINI_API_KEY=your-google-ai-studio-api-key
GEMINI_CHAT_MODEL=gemini-3.8-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768
ATLAS_VECTOR_INDEX_NAME=chunk_vector_index
```

### 3. Create the MongoDB Atlas Vector Search Index
In MongoDB Atlas → **Search & Vector Search** → **Create Search Index** → **Vector Search** → **JSON Editor**, select your database and the `chunks` collection, name the index `chunk_vector_index`, and paste the `definition` from [atlas-vector-index.json](atlas-vector-index.json):
```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
    { "type": "filter", "path": "userId" },
    { "type": "filter", "path": "isActive" },
    { "type": "filter", "path": "documentId" }
  ]
}
```

### 4. Run the Server
```bash
# Development (watch mode)
npm run dev

# Production build & start
npm run build
npm start
```

---
