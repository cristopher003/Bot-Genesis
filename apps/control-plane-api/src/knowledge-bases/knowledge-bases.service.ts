import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";

import { OrganizationSecretsService } from "../organization-secrets/organization-secrets.service.js";
import { ProjectsRepository } from "../projects/projects.repository.js";
import { chunkText } from "./chunking.js";
import type { IngestTextDocumentDto, RetrieveDto } from "./dto/knowledge-base.dto.js";
import { EmbeddingsService } from "./embeddings.service.js";
import type { KbDocumentDto, KnowledgeBaseDto } from "./knowledge-base.mapper.js";
import { KnowledgeBasesRepository } from "./knowledge-bases.repository.js";

const DEFAULT_TOP_K = 4;
const EMBEDDING_KEY = "OPENAI_API_KEY";

@Injectable()
export class KnowledgeBasesService {
  constructor(
    private readonly repository: KnowledgeBasesRepository,
    private readonly projects: ProjectsRepository,
    private readonly secrets: OrganizationSecretsService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  async list(organizationId: string, projectId: string): Promise<{ items: KnowledgeBaseDto[] }> {
    await this.requireProject(organizationId, projectId);
    return { items: await this.repository.listByProject(organizationId, projectId) };
  }

  async create(organizationId: string, projectId: string, name: string): Promise<KnowledgeBaseDto> {
    await this.requireProject(organizationId, projectId);
    return this.repository.create(projectId, name.trim());
  }

  async get(organizationId: string, kbId: string): Promise<KnowledgeBaseDto> {
    const kb = await this.repository.findOne(organizationId, kbId);
    if (!kb) throw new NotFoundException("Knowledge base not found");
    return kb;
  }

  async delete(organizationId: string, kbId: string): Promise<void> {
    const deleted = await this.repository.delete(organizationId, kbId);
    if (!deleted) throw new NotFoundException("Knowledge base not found");
  }

  async listDocuments(organizationId: string, kbId: string): Promise<{ items: KbDocumentDto[] }> {
    await this.get(organizationId, kbId);
    return { items: await this.repository.listDocuments(organizationId, kbId) };
  }

  async ingestText(
    organizationId: string,
    kbId: string,
    dto: IngestTextDocumentDto,
  ): Promise<KbDocumentDto> {
    const kb = await this.get(organizationId, kbId);
    const text = dto.text.trim();
    if (!text) throw new BadRequestException("text must not be empty");
    const filename = (dto.filename?.trim() || "document.txt").slice(0, 255);
    const apiKey = await this.requireEmbeddingKey(organizationId);

    const doc = await this.repository.createDocument({
      knowledgeBaseId: kb.id,
      filename,
      mimeType: "text/plain",
      byteSize: Buffer.byteLength(text, "utf8"),
    });

    try {
      const pieces = chunkText(text);
      if (pieces.length === 0) throw new BadRequestException("no chunks produced");
      const vectors = await this.embeddings.embed(pieces, {
        apiKey,
        model: kb.embeddingModel,
      });
      if (vectors.length !== pieces.length) {
        throw new ServiceUnavailableException("embedding count mismatch");
      }
      await this.repository.insertChunks(
        kb.id,
        doc.id,
        pieces.map((content, ordinal) => ({
          ordinal,
          content,
          embedding: vectors[ordinal]!,
        })),
      );
      const ready = await this.repository.markDocument(doc.id, "ready");
      return ready ?? doc;
    } catch (error) {
      const message = error instanceof Error ? error.message : "ingest failed";
      await this.repository.markDocument(doc.id, "failed", message);
      throw error;
    }
  }

  async deleteDocument(organizationId: string, kbId: string, docId: string): Promise<void> {
    const deleted = await this.repository.deleteDocument(organizationId, kbId, docId);
    if (!deleted) throw new NotFoundException("Document not found");
  }

  async retrieve(
    organizationId: string,
    kbId: string,
    dto: RetrieveDto,
  ): Promise<{ items: Array<{ content: string; ordinal: number }> }> {
    const kb = await this.get(organizationId, kbId);
    const apiKey = await this.requireEmbeddingKey(organizationId);
    const topK = dto.topK ?? DEFAULT_TOP_K;
    const [queryVector] = await this.embeddings.embed([dto.query], {
      apiKey,
      model: kb.embeddingModel,
    });
    if (!queryVector) throw new ServiceUnavailableException("failed to embed query");
    const items = await this.repository.retrieve(organizationId, kbId, queryVector, topK);
    return { items };
  }

  private async requireProject(organizationId: string, projectId: string): Promise<void> {
    const project = await this.projects.findOne(organizationId, projectId);
    if (!project) throw new NotFoundException("Project not found");
  }

  private async requireEmbeddingKey(organizationId: string): Promise<string> {
    const overlay = await this.secrets.buildSecretOverlay(organizationId);
    const key = overlay[EMBEDDING_KEY]?.trim();
    if (!key) {
      throw new BadRequestException(
        `Organization secret ${EMBEDDING_KEY} is required for RAG embeddings`,
      );
    }
    return key;
  }
}
