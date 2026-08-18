import type { KbDocumentRow, KnowledgeBaseRow } from "../database/schema/knowledge-bases.js";

export interface KnowledgeBaseDto {
  id: string;
  projectId: string;
  name: string;
  embeddingModel: string;
  embeddingDims: number;
  createdAt: string;
  updatedAt: string;
}

export interface KbDocumentDto {
  id: string;
  knowledgeBaseId: string;
  filename: string;
  mimeType: string;
  status: string;
  byteSize: number;
  error?: string;
  createdAt: string;
}

export function toKnowledgeBaseDto(row: KnowledgeBaseRow): KnowledgeBaseDto {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    embeddingModel: row.embeddingModel,
    embeddingDims: row.embeddingDims,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toKbDocumentDto(row: KbDocumentRow): KbDocumentDto {
  return {
    id: row.id,
    knowledgeBaseId: row.knowledgeBaseId,
    filename: row.filename,
    mimeType: row.mimeType,
    status: row.status,
    byteSize: row.byteSize,
    ...(row.error ? { error: row.error } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}
