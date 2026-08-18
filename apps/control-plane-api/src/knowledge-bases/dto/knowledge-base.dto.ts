import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";

export class CreateKnowledgeBaseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}

export class IngestTextDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500_000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  filename?: string;
}

export class RetrieveDto {
  @IsString()
  @MinLength(1)
  @MaxLength(8_000)
  query!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  topK?: number;
}

export class ProjectKbParamsDto {
  @IsUUID()
  projectId!: string;
}

export class KnowledgeBaseParamsDto {
  @IsUUID()
  kbId!: string;
}

export class DocumentParamsDto {
  @IsUUID()
  kbId!: string;

  @IsUUID()
  docId!: string;
}
