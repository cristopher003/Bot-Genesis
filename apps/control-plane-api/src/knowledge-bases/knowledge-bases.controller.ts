import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import {
  CreateKnowledgeBaseDto,
  DocumentParamsDto,
  IngestTextDocumentDto,
  KnowledgeBaseParamsDto,
  ProjectKbParamsDto,
  RetrieveDto,
} from "./dto/knowledge-base.dto.js";
import { KnowledgeBasesService } from "./knowledge-bases.service.js";

@Controller()
export class KnowledgeBasesController {
  constructor(private readonly service: KnowledgeBasesService) {}

  @Get("projects/:projectId/knowledge-bases")
  list(@CurrentUser() user: AuthenticatedUser, @Param() params: ProjectKbParamsDto) {
    return this.service.list(user.organizationId, params.projectId);
  }

  @Post("projects/:projectId/knowledge-bases")
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ProjectKbParamsDto,
    @Body() dto: CreateKnowledgeBaseDto,
  ) {
    return this.service.create(user.organizationId, params.projectId, dto.name);
  }

  @Get("knowledge-bases/:kbId")
  get(@CurrentUser() user: AuthenticatedUser, @Param() params: KnowledgeBaseParamsDto) {
    return this.service.get(user.organizationId, params.kbId);
  }

  @Delete("knowledge-bases/:kbId")
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: KnowledgeBaseParamsDto) {
    return this.service.delete(user.organizationId, params.kbId);
  }

  @Get("knowledge-bases/:kbId/documents")
  listDocuments(@CurrentUser() user: AuthenticatedUser, @Param() params: KnowledgeBaseParamsDto) {
    return this.service.listDocuments(user.organizationId, params.kbId);
  }

  @Post("knowledge-bases/:kbId/documents")
  ingestText(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: KnowledgeBaseParamsDto,
    @Body() dto: IngestTextDocumentDto,
  ) {
    return this.service.ingestText(user.organizationId, params.kbId, dto);
  }

  @Delete("knowledge-bases/:kbId/documents/:docId")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDocument(@CurrentUser() user: AuthenticatedUser, @Param() params: DocumentParamsDto) {
    return this.service.deleteDocument(user.organizationId, params.kbId, params.docId);
  }

  @Post("knowledge-bases/:kbId/retrieve")
  retrieve(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: KnowledgeBaseParamsDto,
    @Body() dto: RetrieveDto,
  ) {
    return this.service.retrieve(user.organizationId, params.kbId, dto);
  }
}
