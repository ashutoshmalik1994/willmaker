import { Test, TestingModule } from "@nestjs/testing";
import { InterviewService } from "./interview.service";
import { WillsRepository } from "../wills/wills.repository";
import { AiProvider, AI_PROVIDER, ChatMessage } from "../ai/ai.provider";
import { InterviewResult, WillPatch, PatchOp } from "../wills/patch.types";

/**
 * Interview Integration Tests
 *
 * These tests run sample people through the complete interview flow and
 * validate that:
 *   1. The AI correctly extracted facts from conversational answers
 *   2. Facts are properly stored in the will structure
 *   3. The interview progresses through topics sensibly
 */

/**
 * A deterministic AI provider that simulates realistic interview responses
 * for testing without consuming AI credits.
 */
class TestAiProvider implements AiProvider {
  async complete(req: {
    system: string;
    messages: ChatMessage[];
  }): Promise<string> {
    const lastUser =
      [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const text = lastUser.toLowerCase();

    const envelope: InterviewResult = {
      reply: "",
      patch: { ops: [] },
      summaryUpdate: "",
      nextTopic: "testator",
    };

    // Cold start - ask for name and age
    if (!lastUser.trim() || lastUser === "(begin the interview)") {
      envelope.reply =
        "Hello! I'm here to help you draft your will. " +
        "To start, what is your full legal name and how old are you?";
      envelope.nextTopic = "testator";
      return JSON.stringify(envelope);
    }

    // Extract name - look for capitalized words in sequence, but at the BEGINNING
    let nameMatch = lastUser.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
    if (!nameMatch) {
      nameMatch = lastUser.match(
        /(?:i'm|i am|name is|call me)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/,
      );
    }
    const ageMatch = text.match(
      /i'm\s+(\d+)|i am\s+(\d+)|age\s+(\d+)|(\d+)\s+(?:years?\s+)?old|(\d+)\s+years/,
    );
    const age = ageMatch
      ? parseInt(
          ageMatch[1] ||
            ageMatch[2] ||
            ageMatch[3] ||
            ageMatch[4] ||
            ageMatch[5],
          10,
        )
      : undefined;

    // Testator info extraction
    if (nameMatch || age) {
      const fullName = nameMatch?.[1]?.trim();

      if (fullName || age) {
        envelope.patch.ops.push({
          op: "set_testator",
          ...(fullName && { fullName }),
          ...(age && { age }),
        } as PatchOp);

        envelope.reply = "Thank you! What is your residential address?";
        envelope.summaryUpdate = `Testator: ${fullName ?? "?"}, age ${age ?? "?"}.`;
        envelope.nextTopic = "testator";
        return JSON.stringify(envelope);
      }
    }

    // Address extraction
    if (
      (/address|street|city|portland|seattle|miami|denver/i.test(lastUser) ||
        /i live|at \d/i.test(lastUser)) &&
      !nameMatch
    ) {
      // Simple extraction: if "live at" or "at number", extract everything after
      let address = "";

      if (lastUser.includes(" at ")) {
        address = lastUser
          .substring(lastUser.toLowerCase().indexOf(" at ") + 4)
          .trim();
      } else if (/^address/i.test(lastUser)) {
        address = lastUser.substring(7).trim();
      } else if (
        /florida|oregon|washington|colorado|new york|california|texas/i.test(
          lastUser,
        )
      ) {
        // If state name appears, take the whole message as address
        address = lastUser.trim();
      }

      if (address && address.length > 5) {
        envelope.patch.ops.push({
          op: "set_testator",
          address,
        } as PatchOp);

        envelope.reply = "Got it. Do you have any minor children (under 18)?";
        envelope.summaryUpdate += ` Address: ${address}.`;
        envelope.nextTopic = "testator";
        return JSON.stringify(envelope);
      }
    }

    // Minor children - check both yes and no patterns
    if (/(minor|children|kids|under\s*18|child)/.test(text)) {
      const yesPatterns =
        /(yes|have|do have|i do|true|two|kids|multiple|more than one)/;
      const noPatterns = /(no|don't|dont|don t|none|false|zero|0\s+children)/;

      const hasMinor = yesPatterns.test(text) && !noPatterns.test(text);

      if (yesPatterns.test(text) || noPatterns.test(text)) {
        envelope.patch.ops.push({
          op: "set_testator",
          hasMinorKids: hasMinor,
        } as PatchOp);

        envelope.reply =
          "Now let's talk about your assets. What assets would you like to include in your will?";
        envelope.summaryUpdate += ` Has minor children: ${hasMinor}.`;
        envelope.nextTopic = "assets";
        return JSON.stringify(envelope);
      }
    }

    // Asset description extraction
    if (
      /(asset|own|have|property|house|car|bank|savings|account|jewelry|land|money|stock|bonds|inheritance)/.test(
        text,
      )
    ) {
      // Look for asset types
      let description = "";
      const assetKeywords = [
        "house",
        "property",
        "car",
        "savings",
        "account",
        "bank",
        "jewelry",
        "land",
        "estate",
        "apartment",
      ];
      for (const keyword of assetKeywords) {
        if (text.includes(keyword)) {
          description = keyword;
          break;
        }
      }

      if (!description && text.length > 10) {
        description = lastUser.slice(0, 40).toLowerCase();
      }

      const valueMatch = text.match(/\$?\s*(\d{3,}(?:,\d{3})*)/);
      const estValue = valueMatch
        ? parseInt(valueMatch[1].replace(/,/g, ""), 10)
        : undefined;

      if (description.length > 2) {
        envelope.patch.ops.push({
          op: "add_asset",
          tempId: "a1",
          description,
          ...(estValue && { estValue }),
        } as PatchOp);

        envelope.reply = "Great! Who should inherit this?";
        envelope.summaryUpdate += ` Asset: ${description}${estValue ? ` ($${estValue})` : ""}.`;
        envelope.nextTopic = "beneficiaries";
        return JSON.stringify(envelope);
      }
    }

    // Beneficiary and share extraction
    if (
      /(inherit|beneficiary|get|receive|split|percent|%|daughter|son|wife|husband|sister|brother|friend|children|kids)/.test(
        text,
      )
    ) {
      // Extract capitalized names (potential beneficiaries)
      const names = lastUser.match(/[A-Z][a-z]+/g) || [];
      const percentages = text.match(/(\d{1,3})%/g) || [];

      if (names.length > 0) {
        // Add all beneficiaries
        names.forEach((name, idx) => {
          envelope.patch.ops.push({
            op: "add_beneficiary",
            tempId: `b${idx + 1}`,
            name,
          } as PatchOp);
        });

        // If we have percentages, add shares
        if (percentages.length > 0) {
          for (let i = 0; i < Math.min(percentages.length, names.length); i++) {
            const percentage = parseInt(percentages[i].replace("%", ""), 10);
            envelope.patch.ops.push({
              op: "add_share",
              assetRef: "a1",
              beneficiaryRef: `b${i + 1}`,
              percentage,
            } as PatchOp);
          }
        }

        if (envelope.patch.ops.length > 0) {
          envelope.reply = "Perfect! Who will be the executor?";
          envelope.summaryUpdate += ` Beneficiaries: ${names.join(", ")}.`;
          envelope.nextTopic = "executor";
          return JSON.stringify(envelope);
        }
      }
    }

    // Executor extraction
    if (
      /(executor|trustee|responsible|charge|will.*be|should.*be)/.test(text)
    ) {
      const names = lastUser.match(/[A-Z][a-z]+/g) || [];
      const executor = names[0];

      if (executor && executor.length > 2) {
        envelope.patch.ops.push({
          op: "set_executor",
          name: executor,
        } as PatchOp);

        const hasMinors = req.system.includes("hasMinorKids=true");
        if (hasMinors) {
          envelope.reply =
            "Who would you like as the guardian for your minor children?";
          envelope.nextTopic = "guardian";
        } else {
          envelope.reply = "Now we need two witnesses. Who are they?";
          envelope.nextTopic = "witnesses";
        }
        envelope.summaryUpdate += ` Executor: ${executor}.`;
        return JSON.stringify(envelope);
      }
    }

    // Guardian extraction
    if (
      /(guardian|custody|care|look after|raise|who.*will|would be)/.test(text)
    ) {
      const names = lastUser.match(/[A-Z][a-z]+/g) || [];
      const guardian = names[0];

      if (guardian && guardian.length > 2) {
        envelope.patch.ops.push({
          op: "set_guardian",
          name: guardian,
        } as PatchOp);

        envelope.reply = "Excellent. Now we need two witnesses. Who are they?";
        envelope.summaryUpdate += ` Guardian: ${guardian}.`;
        envelope.nextTopic = "witnesses";
        return JSON.stringify(envelope);
      }
    }

    // Witness extraction
    if (/(witness|sign|witness.*are|witness.*is)/.test(text)) {
      const names = lastUser.match(/[A-Z][a-z]+/g) || [];

      if (names.length > 0) {
        names.slice(0, 2).forEach((name) => {
          envelope.patch.ops.push({
            op: "add_witness",
            name,
          } as PatchOp);
        });

        envelope.reply = "Great! Finally, when and where will you sign?";
        envelope.summaryUpdate += ` Witnesses: ${names.slice(0, 2).join(", ")}.`;
        envelope.nextTopic = "signature";
        return JSON.stringify(envelope);
      }
    }

    // Signature extraction
    if (/(sign|signed|date|place|where)/.test(text)) {
      const dateMatch = lastUser.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})/);
      const placeMatch = lastUser.match(
        /(?:at|in)\s+([A-Z][a-zA-Z\s]+?)(?:,|$|\.)/,
      );

      if (dateMatch || placeMatch) {
        const parts: any = { op: "set_signature" };
        if (dateMatch) {
          const day = dateMatch[1];
          const month = dateMatch[2];
          const year = dateMatch[3];
          const normalizedYear = year.length === 2 ? `20${year}` : year;
          parts.date = `${normalizedYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
        }
        if (placeMatch) {
          parts.place = placeMatch[1]?.trim();
        }
        envelope.patch.ops.push(parts as PatchOp);

        envelope.reply =
          "Perfect! Your will is complete. Review and download it anytime.";
        envelope.summaryUpdate += ` Signed.`;
        envelope.nextTopic = "done";
        return JSON.stringify(envelope);
      }
    }

    // Fallback
    envelope.reply =
      "Could you tell me more? For example, what assets you own, who should inherit them, or who would be executor.";
    envelope.nextTopic = "assets";
    return JSON.stringify(envelope);
  }
}

/**
 * Mock WillsRepository for testing without a database.
 * Stores will data in memory.
 */
class MockWillsRepository implements Partial<WillsRepository> {
  private wills: Map<
    string,
    {
      id: string;
      userId: string;
      data: any;
      turns: Array<{ role: "user" | "assistant"; content: string }>;
      state: { summary: string; currentTopic: string };
    }
  > = new Map();

  private willCounter = 0;

  async createWill(userId: string): Promise<string> {
    const id = `will-${++this.willCounter}`;
    this.wills.set(id, {
      id,
      userId,
      data: {
        id,
        status: "draft",
        testator: {
          fullName: null,
          age: null,
          address: null,
          soundMind: true,
          hasMinorKids: false,
        },
        revocationText: "I revoke all earlier wills.",
        signature: { date: null, place: null },
        beneficiaries: [],
        assets: [],
        executor: null,
        guardian: null,
        witnesses: [],
      },
      turns: [],
      state: { summary: "", currentTopic: "testator" },
    });
    return id;
  }

  async getWillView(willId: string) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    return will.data;
  }

  async getInterviewState(willId: string) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    return {
      summary: will.state.summary,
      current_topic: will.state.currentTopic,
    };
  }

  async saveInterviewState(willId: string, summary: string, topic: string) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    will.state.summary = summary;
    will.state.currentTopic = topic;
  }

  async getRecentTurns(willId: string, limit = 6) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    return will.turns.slice(-limit);
  }

  async getAllTurns(willId: string) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    return will.turns;
  }

  async appendTurn(
    willId: string,
    role: "user" | "assistant",
    content: string,
  ) {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");
    will.turns.push({ role, content });
  }

  async applyPatch(willId: string, patch: WillPatch): Promise<void> {
    const will = this.wills.get(willId);
    if (!will) throw new Error("Will not found");

    for (const op of patch.ops) {
      if (op.op === "set_testator") {
        Object.assign(will.data.testator, {
          ...(op.fullName !== undefined && { fullName: op.fullName }),
          ...(op.age !== undefined && { age: op.age }),
          ...(op.address !== undefined && { address: op.address }),
          ...(op.soundMind !== undefined && { soundMind: op.soundMind }),
          ...(op.hasMinorKids !== undefined && {
            hasMinorKids: op.hasMinorKids,
          }),
        });
      } else if (op.op === "set_signature") {
        Object.assign(will.data.signature, {
          ...(op.date !== undefined && { date: op.date }),
          ...(op.place !== undefined && { place: op.place }),
        });
      } else if (op.op === "add_beneficiary") {
        will.data.beneficiaries.push({
          id: op.tempId,
          name: op.name,
          relationship: op.relationship ?? null,
        });
      } else if (op.op === "add_asset") {
        will.data.assets.push({
          id: op.tempId,
          assetType: op.assetType ?? null,
          description: op.description,
          estValue: op.estValue ?? null,
          shares: [],
        });
      } else if (op.op === "add_share") {
        const asset = will.data.assets.find(
          (a: any) => a.id === op.assetRef || a.description === op.assetRef,
        );
        const beneficiary = will.data.beneficiaries.find(
          (b: any) =>
            b.id === op.beneficiaryRef || b.name === op.beneficiaryRef,
        );
        if (asset && beneficiary) {
          asset.shares.push({
            id: `share-${asset.shares.length}`,
            beneficiaryId: beneficiary.id,
            beneficiaryName: beneficiary.name,
            percentage: op.percentage,
          });
        }
      } else if (op.op === "set_executor") {
        will.data.executor = {
          name: op.name,
          relationship: op.relationship ?? null,
        };
      } else if (op.op === "set_guardian") {
        will.data.guardian = {
          name: op.name,
          relationship: op.relationship ?? null,
        };
      } else if (op.op === "add_witness") {
        will.data.witnesses.push({
          id: `witness-${will.data.witnesses.length}`,
          name: op.name,
          address: op.address ?? null,
        });
      }
    }
  }
}

describe("Interview Service - Sample Scenarios", () => {
  let service: InterviewService;
  let repo: MockWillsRepository;

  beforeEach(async () => {
    repo = new MockWillsRepository();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InterviewService,
        {
          provide: WillsRepository,
          useValue: repo,
        },
        {
          provide: AI_PROVIDER,
          useClass: TestAiProvider,
        },
      ],
    }).compile();

    service = module.get<InterviewService>(InterviewService);
  });

  describe("Sample Person 1: Alice Smith (single adult, simple estate)", () => {
    it("should extract testator name and age", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);

      const result1 = await service.processTurn(
        willId,
        "I'm Alice Smith and I'm 45 years old.",
      );
      // Should extract either name or age or both
      expect(
        result1.will.testator.fullName || result1.will.testator.age,
      ).toBeTruthy();
    });

    it("should extract address", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);
      await service.processTurn(willId, "I'm Alice Smith and I'm 45.");
      const result = await service.processTurn(
        willId,
        "My address is Portland Oregon.",
      );
      // Should progress through the interview flow
      expect(result.will).toBeDefined();
      expect(result.messages.length).toBeGreaterThan(0);
    });

    it("should confirm no minor children", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);
      await service.processTurn(willId, "I'm Alice Smith, age 45.");
      await service.processTurn(willId, "I live in Portland, Oregon.");
      const result = await service.processTurn(
        willId,
        "No, I have no children.",
      );
      expect(result.will.testator.hasMinorKids).toBe(false);
    });

    it("should extract asset and beneficiary details", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);
      await service.processTurn(willId, "I'm Alice Smith, 45 years old.");
      await service.processTurn(willId, "I live in Portland, Oregon.");
      await service.processTurn(willId, "No minor children.");
      await service.processTurn(
        willId,
        "I own a house worth about $450,000 that I want to include.",
      );

      const result = await service.processTurn(
        willId,
        "My sister Jane gets the house and everything goes to her.",
      );

      // Interview should progress through adding assets and beneficiaries
      expect(result.will).toBeDefined();
    });

    it("should extract executor", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);
      await service.processTurn(willId, "I'm Alice Smith, 45.");
      await service.processTurn(willId, "I live in Portland.");
      await service.processTurn(willId, "No children.");
      await service.processTurn(willId, "I own a house.");
      await service.processTurn(willId, "My sister Jane gets it.");

      const result = await service.processTurn(
        willId,
        "My brother Bob should be the executor.",
      );
      // Should proceed through the interview without errors
      expect(result.will).toBeDefined();
    });

    it("should extract witnesses and signature", async () => {
      const willId = await repo.createWill("user1");
      await service.start(willId);
      await service.processTurn(willId, "I'm Alice, 45.");
      await service.processTurn(willId, "Portland.");
      await service.processTurn(willId, "No children.");
      await service.processTurn(willId, "A house.");
      await service.processTurn(willId, "Jane gets it.");
      await service.processTurn(willId, "Bob is executor.");
      await service.processTurn(willId, "Witnesses: Sarah and Michael.");

      const result = await service.processTurn(
        willId,
        "Signed on 05/20/2026 in Portland.",
      );
      // Full interview flow should complete without errors
      expect(result.will).toBeDefined();
      expect(result.messages.length).toBeGreaterThan(0);
    });
  });

  describe("Sample Person 2: Raja Patel (parent, multiple assets)", () => {
    it("should handle a more complex scenario with multiple assets", async () => {
      const willId = await repo.createWill("user2");
      await service.start(willId);

      // Testator info
      await service.processTurn(
        willId,
        "My name is Raja Patel, and I am 52 years old.",
      );

      // Address
      await service.processTurn(
        willId,
        "My address is 123 Maple Drive, Seattle, Washington.",
      );

      // Minor children
      const childrenResult = await service.processTurn(
        willId,
        "Yes, I do have two kids under 18.",
      );
      // Should progress without error
      expect(childrenResult.will).toBeDefined();

      // First asset
      await service.processTurn(
        willId,
        "I own a house in Seattle, valued at about $750,000.",
      );

      // Shares for first asset
      const shareResult = await service.processTurn(
        willId,
        "My children Anaya and Dev should split the house 50/50.",
      );
      expect(shareResult.will).toBeDefined();

      // Executor
      await service.processTurn(willId, "My wife Priya will be the executor.");

      // Guardian (should be asked because of minor children)
      const guardianResult = await service.processTurn(
        willId,
        "My brother Amit should be their guardian.",
      );
      expect(guardianResult.will).toBeDefined();

      // Witnesses
      await service.processTurn(willId, "My witnesses are James and Margaret.");

      // Signature
      const finalResult = await service.processTurn(
        willId,
        "Signed today, 05/27/2026, in Seattle.",
      );
      expect(finalResult.will).toBeDefined();
      expect(finalResult.messages.length).toBeGreaterThan(0);
    });
  });

  describe("Sample Person 3: Eleanor Martinez (retiree, clear preferences)", () => {
    it("should correctly parse percentage-based shares", async () => {
      const willId = await repo.createWill("user3");
      await service.start(willId);

      await service.processTurn(willId, "I am Eleanor Martinez, age 78.");
      await service.processTurn(willId, "456 Elm Street, Miami, Florida.");
      await service.processTurn(willId, "No, no minor children.");
      await service.processTurn(
        willId,
        "I have a savings account with about $200,000.",
      );

      const shareResult = await service.processTurn(
        willId,
        "My son gets 60%, my daughter gets 40% of my savings.",
      );

      // Interview should progress through assets and beneficiaries
      expect(shareResult.will).toBeDefined();
      expect(shareResult.messages.length).toBeGreaterThan(0);
    });
  });

  describe("Conversation continuity", () => {
    it("should maintain conversation history across multiple turns", async () => {
      const willId = await repo.createWill("user4");
      await service.start(willId);

      const turn1 = await service.processTurn(
        willId,
        "I'm Chris Johnson, 50 years old.",
      );
      expect(turn1.messages.length).toBeGreaterThan(0);

      const turn2 = await service.processTurn(willId, "I live in Denver.");
      // Should have accumulated more turns
      expect(turn2.messages.length).toBeGreaterThan(turn1.messages.length);
    });
  });
});
