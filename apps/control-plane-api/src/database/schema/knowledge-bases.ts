import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { projects } from "./projects.js";

/** Project-scoped RAG knowledge base (embeddings stored in kb_chunks). */
export const knowledgeBases = pgTable("knowledge_bases", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  embeddingModel: text("embedding_model").notNull().default("text-embedding-3-small"),
  embeddingDims: integer("embedding_dims").notNull().default(1536),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const kbDocuments = pgTable("kb_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  knowledgeBaseId: uuid("knowledge_base_id")
    .notNull()
    .references(() => knowledgeBases.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull().default("text/plain"),
  status: text("status").notNull().default("pending"),
  byteSize: integer("byte_size").notNull().default(0),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

/**
 * Chunk rows. The `embedding` column is `vector(1536)` (see migration) and is
 * read/written via raw SQL — Drizzle has no first-class pgvector column type here.
 */
export const kbChunks = pgTable("kb_chunks", {
  id: uuid("id").primaryKey().defaultRandom(),
  documentId: uuid("document_id")
    .notNull()
    .references(() => kbDocuments.id, { onDelete: "cascade" }),
  knowledgeBaseId: uuid("knowledge_base_id")
    .notNull()
    .references(() => knowledgeBases.id, { onDelete: "cascade" }),
  ordinal: integer("ordinal").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export type KnowledgeBaseRow = typeof knowledgeBases.$inferSelect;
export type KbDocumentRow = typeof kbDocuments.$inferSelect;
