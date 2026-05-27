import { config as loadEnv } from "dotenv";
import { join } from "path";
import { Logger, Module } from "@nestjs/common";
import { AI_PROVIDER } from "./ai.provider";
import { AnthropicProvider } from "./anthropic.provider";
import { OpenAiProvider } from "./openai.provider";
import { MockProvider } from "./mock.provider";

loadEnv({ path: join(__dirname, "..", "..", ".env") });

/**
 * Picks the AI provider at startup based on AI_PROVIDER.
 * Falls back to the mock provider (with a warning) if a real
 * provider is selected but its key is missing -- so the app always
 * boots and a reviewer is never stuck.
 */
@Module({
  providers: [
    {
      provide: AI_PROVIDER,
      useFactory: () => {
        const log = new Logger("AiModule");
        const choice = (process.env.AI_PROVIDER || "mock").toLowerCase();

        if (choice === "anthropic") {
          if (!process.env.ANTHROPIC_API_KEY) {
            log.warn(
              "AI_PROVIDER=anthropic but ANTHROPIC_API_KEY missing -> using mock",
            );
            return new MockProvider();
          }
          log.log("Using Anthropic Claude provider");
          return new AnthropicProvider();
        }
        if (choice === "openai") {
          if (!process.env.OPENAI_API_KEY) {
            log.warn(
              "AI_PROVIDER=openai but OPENAI_API_KEY missing -> using mock",
            );
            return new MockProvider();
          }
          log.log("Using OpenAI provider");
          return new OpenAiProvider();
        }
        log.log("Using deterministic mock provider (no AI key needed)");
        return new MockProvider();
      },
    },
  ],
  exports: [AI_PROVIDER],
})
export class AiModule {}
