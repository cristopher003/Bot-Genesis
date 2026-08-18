import { BadGatewayException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * OpenAI-compatible embeddings via fetch (no openai SDK dependency).
 * Uses org vault key passed by the caller (never logged).
 */
@Injectable()
export class EmbeddingsService {
  private readonly defaultBaseUrl: string;

  constructor(config: ConfigService) {
    this.defaultBaseUrl = (config.get<string>("EMBEDDINGS_BASE_URL") ?? "https://api.openai.com/v1").replace(
      /\/+$/,
      "",
    );
  }

  async embed(
    texts: string[],
    options: { apiKey: string; model: string },
  ): Promise<number[][]> {
    if (texts.length === 0) return [];
    let response: Response;
    try {
      response = await fetch(`${this.defaultBaseUrl}/embeddings`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({ model: options.model, input: texts }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new BadGatewayException("embeddings provider is unavailable");
    }
    if (!response.ok) {
      throw new BadGatewayException(`embeddings provider returned ${response.status}`);
    }
    const body = (await response.json()) as {
      data?: Array<{ embedding?: number[]; index?: number }>;
    };
    if (!Array.isArray(body.data)) {
      throw new BadGatewayException("embeddings provider returned malformed body");
    }
    const sorted = [...body.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    return sorted.map((row) => {
      if (!Array.isArray(row.embedding) || row.embedding.length === 0) {
        throw new BadGatewayException("embeddings provider returned empty vector");
      }
      return row.embedding;
    });
  }
}
