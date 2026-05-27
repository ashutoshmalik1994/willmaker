import { config as loadEnv } from "dotenv";
import { join } from "path";
import Anthropic from "@anthropic-ai/sdk";
import { AiProvider, CompletionRequest } from "./ai.provider";

loadEnv({ path: join(__dirname, "..", "..", ".env") });

/** Anthropic Claude implementation of the AiProvider interface. */
export class AnthropicProvider implements AiProvider {
  private readonly client: Anthropic;
  private readonly model: string;

  constructor() {
    this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    this.model = process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022";
  }

  async complete(req: CompletionRequest): Promise<string> {
    const res = await this.client.messages.create({
      model: this.model,
      max_tokens: req.maxTokens ?? 1024,
      temperature: req.temperature ?? 0.3,
      system: req.system,
      messages: req.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });
    // Concatenate any text blocks in the response.
    return res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
  }
}
