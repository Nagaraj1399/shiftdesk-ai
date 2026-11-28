import { FrontAgent } from "./agents/frontAgent.ts";
import { EscalationAgent } from "./agents/escalationAgent.ts";
import { defaultGeminiGenerateTurn, type GenerateTurnFn } from "./agentRunner.ts";
import { evaluateCallerSignal } from "./sentiment.ts";
import type { ConversationContext } from "./context.ts";
import type { ConversationContextSnapshot, ToolCallRecord } from "./types.ts";

export interface RouteTurnResult {
  reply: string;
  didEscalateThisTurn: boolean;
  toolCalls: ToolCallRecord[];
  totalTokens: number;
  context: ConversationContextSnapshot;
}

export class Orchestrator {
  public readonly escalationThreshold: number;
  private readonly frontAgent: FrontAgent;
  private readonly escalationAgent: EscalationAgent;

  constructor(
    escalationThreshold = -0.5,
    generateTurn: GenerateTurnFn = defaultGeminiGenerateTurn
  ) {
    this.escalationThreshold = escalationThreshold;
    this.frontAgent = new FrontAgent(generateTurn);
    this.escalationAgent = new EscalationAgent(generateTurn);
  }

  public async routeTurn(
    ctx: ConversationContext,
    callerText: string
  ): Promise<RouteTurnResult> {
    const evaluation = evaluateCallerSignal(callerText, ctx);
    ctx.detectedLanguage = evaluation.detectedLanguage;
    ctx.recordSentiment(evaluation.score, evaluation.signals);

    if (ctx.escalated) {
      const { reply, toolCalls, totalTokens } = await this.escalationAgent.handleTurn(
        ctx,
        callerText
      );
      return {
        reply,
        didEscalateThisTurn: false,
        toolCalls,
        totalTokens,
        context: ctx.toSnapshot(),
      };
    }

    if (
      evaluation.score <= this.escalationThreshold ||
      evaluation.explicitEscalation ||
      evaluation.complexityEscalation
    ) {
      const reason =
        evaluation.reason ??
        `Sentiment score ${evaluation.score.toFixed(2)} crossed threshold ${this.escalationThreshold.toFixed(2)}`;
      ctx.escalate(reason);

      // Context-preserving A2A hand-off: pass the exact ctx object by reference
      const { reply, toolCalls, totalTokens } = await this.escalationAgent.handleTurn(
        ctx,
        callerText
      );
      return {
        reply,
        didEscalateThisTurn: true,
        toolCalls,
        totalTokens,
        context: ctx.toSnapshot(),
      };
    }

    const { reply, toolCalls, totalTokens } = await this.frontAgent.handleTurn(ctx, callerText);
    return {
      reply,
      didEscalateThisTurn: false,
      toolCalls,
      totalTokens,
      context: ctx.toSnapshot(),
    };
  }
}
