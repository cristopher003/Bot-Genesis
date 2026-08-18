import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, exists, sql } from "drizzle-orm";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { kbChunks, kbDocuments, knowledgeBases, projects } from "../database/schema/index.js";
import { formatEmbeddingLiteral, assertVectorLiteral } from "./chunking.js";
import { toKbDocumentDto, toKnowledgeBaseDto, type KbDocumentDto, type KnowledgeBaseDto } from "./knowledge-base.mapper.js";

@Injectable()
export class KnowledgeBasesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  private kbInOrg(organizationId: string) {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(projects)
        .where(and(eq(projects.id, knowledgeBases.projectId), eq(projects.organizationId, organizationId))),
    );
  }

  async listByProject(organizationId: string, projectId: string): Promise<KnowledgeBaseDto[]> {
    const rows = await this.db
      .select()
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.projectId, projectId), this.kbInOrg(organizationId)))
      .orderBy(desc(knowledgeBases.createdAt));
    return rows.map(toKnowledgeBaseDto);
  }

  async findOne(organizationId: string, kbId: string): Promise<KnowledgeBaseDto | null> {
    const [row] = await this.db
      .select()
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), this.kbInOrg(organizationId)))
      .limit(1);
    return row ? toKnowledgeBaseDto(row) : null;
  }

  async create(projectId: string, name: string): Promise<KnowledgeBaseDto> {
    const [row] = await this.db
      .insert(knowledgeBases)
      .values({ projectId, name })
      .returning();
    if (!row) throw new Error("insert knowledge_bases returned no row");
    return toKnowledgeBaseDto(row);
  }

  async delete(organizationId: string, kbId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), this.kbInOrg(organizationId)))
      .returning({ id: knowledgeBases.id });
    return deleted.length > 0;
  }

  async listDocuments(organizationId: string, kbId: string): Promise<KbDocumentDto[]> {
    const kb = await this.findOne(organizationId, kbId);
    if (!kb) return [];
    const rows = await this.db
      .select()
      .from(kbDocuments)
      .where(eq(kbDocuments.knowledgeBaseId, kbId))
      .orderBy(desc(kbDocuments.createdAt));
    return rows.map(toKbDocumentDto);
  }

  async createDocument(input: {
    knowledgeBaseId: string;
    filename: string;
    mimeType: string;
    byteSize: number;
  }): Promise<KbDocumentDto> {
    const [row] = await this.db
      .insert(kbDocuments)
      .values({
        knowledgeBaseId: input.knowledgeBaseId,
        filename: input.filename,
        mimeType: input.mimeType,
        byteSize: input.byteSize,
        status: "pending",
      })
      .returning();
    if (!row) throw new Error("insert kb_documents returned no row");
    return toKbDocumentDto(row);
  }

  async markDocument(
    docId: string,
    status: "ready" | "failed",
    error?: string,
  ): Promise<KbDocumentDto | null> {
    const [row] = await this.db
      .update(kbDocuments)
      .set({ status, error: error ?? null })
      .where(eq(kbDocuments.id, docId))
      .returning();
    return row ? toKbDocumentDto(row) : null;
  }

  async insertChunks(
    knowledgeBaseId: string,
    documentId: string,
    chunks: Array<{ ordinal: number; content: string; embedding: number[] }>,
  ): Promise<void> {
    for (const chunk of chunks) {
      const literal = assertVectorLiteral(formatEmbeddingLiteral(chunk.embedding));
      await this.db.execute(sql`
        INSERT INTO kb_chunks (document_id, knowledge_base_id, ordinal, content, embedding)
        VALUES (
          ${documentId}::uuid,
          ${knowledgeBaseId}::uuid,
          ${chunk.ordinal},
          ${chunk.content},
          ${sql.raw(`'${literal}'::vector`)}
        )
      `);
    }
  }

  async deleteDocument(organizationId: string, kbId: string, docId: string): Promise<boolean> {
    const kb = await this.findOne(organizationId, kbId);
    if (!kb) return false;
    const deleted = await this.db
      .delete(kbDocuments)
      .where(and(eq(kbDocuments.id, docId), eq(kbDocuments.knowledgeBaseId, kbId)))
      .returning({ id: kbDocuments.id });
    return deleted.length > 0;
  }

  async retrieve(
    organizationId: string,
    kbId: string,
    queryEmbedding: number[],
    topK: number,
  ): Promise<Array<{ content: string; ordinal: number }>> {
    const kb = await this.findOne(organizationId, kbId);
    if (!kb) return [];
    const literal = assertVectorLiteral(formatEmbeddingLiteral(queryEmbedding));
    const result = await this.db.execute(sql`
      SELECT content, ordinal
      FROM kb_chunks
      WHERE knowledge_base_id = ${kbId}::uuid
      ORDER BY embedding <=> ${sql.raw(`'${literal}'::vector`)}
      LIMIT ${topK}
    `);
    const rows = (result as unknown as { rows?: Array<Record<string, unknown>> }).rows ?? [];
    return rows.map((row) => ({
      content: String(row.content ?? ""),
      ordinal: Number(row.ordinal ?? 0),
    }));
  }

  async countChunks(kbId: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(kbChunks)
      .where(eq(kbChunks.knowledgeBaseId, kbId));
    return row?.value ?? 0;
  }

  async listDocumentsOrdered(kbId: string): Promise<KbDocumentDto[]> {
    const rows = await this.db
      .select()
      .from(kbDocuments)
      .where(eq(kbDocuments.knowledgeBaseId, kbId))
      .orderBy(asc(kbDocuments.createdAt));
    return rows.map(toKbDocumentDto);
  }
}
