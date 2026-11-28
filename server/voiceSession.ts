import { Modality, type LiveServerMessage } from "@google/genai";
import type { WebSocket } from "ws";
import { getGeminiClient } from "./geminiClient.ts";
import { getOrCreateContext, type ConversationContext } from "./context.ts";
import { evaluateCallerSignal } from "./sentiment.ts";
import { executeGroundingTool, GROUNDING_TOOL_DECLARATIONS } from "./tools.ts";
import { EscalationAgent } from "./agents/escalationAgent.ts";
import type { ToolCallRecord } from "./types.ts";

type LiveSession = Awaited<ReturnType<ReturnType<typeof getGeminiClient>["live"]["connect"]>>;

function buildFrontLiveInstruction(ctx: ConversationContext): string {
  const recentContext =
    ctx.turns.length > 0
      ? "\nExisting conversation turns so far:\n" +
        ctx.turns
          .map((t) => `${t.speaker.toUpperCase()}: ${t.text}`)
          .join("\n")
      : "";

  return [
    "You are FrontAgent, the frontline real-time voice operations assistant for ShiftDesk AI.",
    "Speak naturally, warmly, and concisely (2-3 spoken sentences per turn).",
    "You handle routine requests: booking lookups, inventory checks, and creating support tickets.",
    "STRICT GROUNDING RULE: Never guess or invent booking IDs, slot times, SKUs, stock counts, or ticket numbers.",
    "Always call `get_booking`, `search_bookings`, `get_inventory_item`, `search_inventory`, or `create_ticket` to look up real SQLite data before answering.",
    "Support callers in English, Tamil, or Hindi seamlessly—reply in the language the caller uses.",
    recentContext,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildEscalationLiveInstruction(ctx: ConversationContext): string {
  return [
    EscalationAgent.buildSystemInstruction(ctx),
    "VOICE DELIVERY RULES: Speak calmly, empathetically, and decisively in 2-3 clear spoken sentences.",
    "Acknowledge the caller's exact prior issue, booking/SKU IDs, and frustration immediately—never ask them to repeat themselves.",
  ].join("\n");
}

export async function attachVoiceSession(clientWs: WebSocket, sessionId: string): Promise<void> {
  const ctx = getOrCreateContext(sessionId);
  let liveSession: LiveSession | null = null;
  let closed = false;
  let handoffInProgress = false;

  let pendingCallerTranscript = "";
  let pendingAgentTranscript = "";
  let pendingToolCalls: ToolCallRecord[] = [];

  const safeSend = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === 1) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  const sendDisconnectError = (message: string) => {
    safeSend({
      type: "sidecar",
      error: "disconnected",
      message,
      escalated: ctx.escalated,
      context: ctx.toSnapshot(),
    });
  };

  const flushPendingTurns = async () => {
    const callerText = pendingCallerTranscript.trim();
    const agentText = pendingAgentTranscript.trim();
    const tools = [...pendingToolCalls];

    pendingCallerTranscript = "";
    pendingAgentTranscript = "";
    pendingToolCalls = [];

    let shouldTriggerHandoff = false;

    if (callerText) {
      const evaluation = evaluateCallerSignal(callerText, ctx);
      ctx.detectedLanguage = evaluation.detectedLanguage;
      ctx.recordSentiment(evaluation.score, evaluation.signals);
      ctx.addTurn("caller", callerText);

      if (
        !ctx.escalated &&
        (evaluation.score <= ctx.escalationThreshold ||
          evaluation.explicitEscalation ||
          evaluation.complexityEscalation)
      ) {
        const reason =
          evaluation.reason ??
          `Sentiment score ${evaluation.score.toFixed(2)} crossed threshold ${ctx.escalationThreshold.toFixed(2)}`;
        ctx.escalate(reason);
        shouldTriggerHandoff = true;
      }
    }

    if (agentText) {
      ctx.addTurn("agent", agentText, {
        agentRole: ctx.activeAgent === "escalation" && !shouldTriggerHandoff ? "escalation" : "front",
        toolCalls: tools,
      });
    }

    if (callerText || agentText || tools.length > 0) {
      safeSend({
        type: "sidecar",
        escalated: ctx.escalated,
        didEscalateThisTurn: shouldTriggerHandoff,
        transcript: agentText || callerText,
        context: ctx.toSnapshot(),
      });
    }

    if (shouldTriggerHandoff && !handoffInProgress && !closed) {
      await performLiveHandoff();
    }
  };

  const connectLive = async (role: "front" | "escalation"): Promise<LiveSession> => {
    const ai = getGeminiClient();
    const voiceName = role === "escalation" ? "Charon" : "Zephyr";
    const systemInstruction =
      role === "escalation"
        ? buildEscalationLiveInstruction(ctx)
        : buildFrontLiveInstruction(ctx);

    const session = await ai.live.connect({
      model: "gemini-3.8-live",
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: GROUNDING_TOOL_DECLARATIONS }],
        systemInstruction,
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (closed) return;

          const content = message.serverContent;
          if (content?.interrupted) {
            pendingAgentTranscript = "";
            safeSend({ type: "interrupted" });
          }

          if (content?.inputTranscription?.text) {
            pendingCallerTranscript += content.inputTranscription.text;
            safeSend({
              type: "interim_caller",
              text: pendingCallerTranscript,
            });
          }

          if (content?.outputTranscription?.text) {
            pendingAgentTranscript += content.outputTranscription.text;
            safeSend({
              type: "interim_agent",
              text: pendingAgentTranscript,
              agentRole: ctx.activeAgent,
            });
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend({
                type: "audio",
                audio: part.inlineData.data,
                agentRole: ctx.activeAgent,
              });
            }
          }

          const toolCalls = message.toolCall?.functionCalls ?? [];
          if (toolCalls.length > 0) {
            const functionResponses = toolCalls.map((call) => {
              const { result, record } = executeGroundingTool(
                call.name ?? "",
                (call.args as Record<string, unknown>) ?? {},
                ctx
              );
              pendingToolCalls.push(record);
              return {
                id: call.id,
                name: call.name ?? "",
                response: { result },
              };
            });

            safeSend({
              type: "tool_activity",
              toolCalls: pendingToolCalls,
              context: ctx.toSnapshot(),
            });

            session.sendToolResponse({ functionResponses });
          }

          if (content?.turnComplete) {
            void flushPendingTurns();
          }
        },
        onerror: (err: unknown) => {
          if (closed || handoffInProgress) return;
          const msg = err instanceof Error ? err.message : "Live voice stream error";
          sendDisconnectError(msg);
          closed = true;
          clientWs.close();
        },
        onclose: () => {
          if (closed || handoffInProgress) return;
          sendDisconnectError("Gemini Live session closed unexpectedly.");
          closed = true;
          clientWs.close();
        },
      },
    });

    return session;
  };

  const performLiveHandoff = async () => {
    handoffInProgress = true;
    try {
      const oldSession = liveSession;
      liveSession = null;
      if (oldSession) {
        try {
          oldSession.close();
        } catch {
          // ignore close errors during hand-off
        }
      }

      // Interrupt any residual FrontAgent audio on client before specialist speaks
      safeSend({ type: "interrupted" });

      liveSession = await connectLive("escalation");
      safeSend({
        type: "sidecar",
        escalated: true,
        didEscalateThisTurn: false,
        transcript: "Specialist EscalationAgent connected with full context.",
        context: ctx.toSnapshot(),
      });

      // Trigger specialist opening turn grounded on inherited ctx.turns (no repeat-yourself!)
      liveSession.sendRealtimeInput({
        text: "You have just received the escalated live call from FrontAgent. Greet the caller briefly as the Senior Specialist, immediately reference their specific issue and IDs from the shared context without asking them to repeat anything, and state the concrete resolution step or priority ticket you are handling.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to complete specialist hand-off";
      sendDisconnectError(msg);
      closed = true;
      clientWs.close();
    } finally {
      handoffInProgress = false;
    }
  };

  try {
    const initialRole = ctx.escalated ? "escalation" : "front";
    liveSession = await connectLive(initialRole);
    safeSend({
      type: "ready",
      escalated: ctx.escalated,
      context: ctx.toSnapshot(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to open Gemini Live session";
    sendDisconnectError(msg);
    closed = true;
    clientWs.close();
    return;
  }

  clientWs.on("message", (raw) => {
    if (closed || !liveSession || handoffInProgress) return;
    try {
      const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
      if (msg.audio) {
        liveSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
        });
      } else if (msg.text && msg.text.trim()) {
        const callerText = msg.text.trim();
        pendingCallerTranscript = callerText;
        liveSession.sendRealtimeInput({ text: callerText });
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  clientWs.on("close", () => {
    closed = true;
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      liveSession = null;
    }
  });
}
