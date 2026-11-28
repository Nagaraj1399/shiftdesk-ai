import type { Content, FunctionCall, GenerateContentResponse } from "@google/genai";
import { getGeminiClient } from "./geminiClient.ts";

export interface ModelTurnInput {
  model: string;
  contents: Content[];
  systemInstruction: string;
  agentRole: "front" | "escalation";
  tools: Array<{ functionDeclarations: unknown[] }>;
}

export interface ModelTurnOutput {
  text?: string;
  functionCalls?: FunctionCall[];
  modelContent?: Content;
  totalTokens?: number;
}

export type GenerateTurnFn = (input: ModelTurnInput) => Promise<ModelTurnOutput>;

export const defaultGeminiGenerateTurn: GenerateTurnFn = async (input) => {
  const ai = getGeminiClient();
  const response: GenerateContentResponse = await ai.models.generateContent({
    model: input.model,
    contents: input.contents,
    config: {
      systemInstruction: input.systemInstruction,
      tools: input.tools as never,
    },
  });

  return {
    text: response.text,
    functionCalls: response.functionCalls,
    modelContent: response.candidates?.[0]?.content,
    totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
  };
};
