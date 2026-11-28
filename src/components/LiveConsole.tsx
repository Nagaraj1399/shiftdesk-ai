import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  ShieldAlert,
  UserCheck,
  Volume2,
} from "lucide-react";
import type { ConversationContextSnapshot, ToolCallRecord } from "../types";

interface LiveConsoleProps {
  context: ConversationContextSnapshot;
  voiceStatus: "idle" | "connecting" | "connected" | "error";
  voiceError: string | null;
  micLevel: number;
  interimCaller: string;
  interimAgent: string;
  sendingTurn: boolean;
  textError: string | null;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onSendTextTurn: (text: string) => Promise<void>;
}

const QUICK_SCENARIOS = [
  {
    label: "Check booking BK-1001",
    prompt: "Can you check the status of booking BK-1001?",
  },
  {
    label: "Check stock SKU-103",
    prompt: "Is compressor capacitor SKU-103 in stock right now?",
  },
  {
    label: "Trigger A2A escalation",
    prompt:
      "This is the third time I've called about booking BK-1001 and it is still not fixed! I need a specialist right now.",
  },
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function summarizeToolCall(tc: ToolCallRecord): string {
  const argsText = Object.entries(tc.args)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(", ");
  const res = tc.result as Record<string, unknown> | null;
  if (!res) return `${tc.name}(${argsText})`;
  if ("found" in res && res.found === false) {
    return `${tc.name}(${argsText}) -> not found in SQLite`;
  }
  if ("status" in res && "id" in res) {
    return `${tc.name}(${argsText}) -> ${String(res.id)} (${String(res.status)})`;
  }
  if ("qty_available" in res && "sku" in res) {
    return `${tc.name}(${argsText}) -> ${String(res.sku)}: ${String(res.qty_available)} units`;
  }
  if ("matches" in res && Array.isArray(res.matches)) {
    return `${tc.name}(${argsText}) -> ${res.matches.length} row(s)`;
  }
  return `${tc.name}(${argsText})`;
}

export const LiveConsole: React.FC<LiveConsoleProps> = ({
  context,
  voiceStatus,
  voiceError,
  micLevel,
  interimCaller,
  interimAgent,
  sendingTurn,
  textError,
  onStartVoice,
  onStopVoice,
  onSendTextTurn,
}) => {
  const [draft, setDraft] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [context.turns.length, interimCaller, interimAgent]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sendingTurn) return;
    setDraft("");
    await onSendTextTurn(trimmed);
  };

  // Convert -1..+1 sentiment score to 0..100% meter position
  const sentimentPercent = Math.round(((context.sentimentScore + 1) / 2) * 100);
  const thresholdPercent = Math.round(((context.escalationThreshold + 1) / 2) * 100);
  const latestSentimentPoint =
    context.sentimentHistory.length > 0
      ? context.sentimentHistory[context.sentimentHistory.length - 1]
      : null;

  const languageLabel =
    context.detectedLanguage === "ta"
      ? "Tamil (ta)"
      : context.detectedLanguage === "hi"
        ? "Hindi (hi)"
        : "English (en)";

  return (
    <div className="space-y-6">
      {/* Live Escalation Banner */}
      {context.escalated && (
        <div
          data-testid="escalation-banner"
          role="status"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-red-200 bg-red-50/90 px-5 py-4 text-red-950"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-semibold text-sm tracking-tight text-red-900">
                  ESCALATED
                </span>
                <ArrowRight className="h-4 w-4 text-red-600" />
                <span className="font-semibold text-sm text-red-900">
                  Specialist Agent Active
                </span>
                <span className="text-xs text-red-700 font-mono tabular-nums">
                  {context.turns.length} turns preserved in shared context
                </span>
              </div>
              <p className="text-xs text-red-800 mt-1">
                {context.escalationReason ?? "Sentiment or complexity threshold crossed."}
              </p>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums text-red-800 shrink-0">
            Score {context.sentimentScore.toFixed(2)} / Gate {context.escalationThreshold.toFixed(2)}
          </div>
        </div>
      )}

      {/* Disconnected / WebSocket Error Banner */}
      {voiceStatus === "error" && voiceError && (
        <div
          data-testid="voice-error-banner"
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-amber-950"
        >
          <div className="flex items-center gap-2.5 text-sm">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              <strong className="font-semibold">Voice stream disconnected:</strong>{" "}
              {voiceError}
            </span>
          </div>
          <button
            type="button"
            onClick={onStartVoice}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-medium hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reconnect Voice
          </button>
        </div>
      )}

      {/* Main 2-column workspace split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left/Primary Column: Voice Session + Transcript */}
        <section className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Voice Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 bg-slate-50/70">
            <div className="flex items-center gap-3">
              {voiceStatus === "connected" ? (
                <button
                  type="button"
                  onClick={onStopVoice}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MicOff className="h-4 w-4" />
                  End Voice Call
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartVoice}
                  disabled={voiceStatus === "connecting"}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                  {voiceStatus === "connecting" ? "Connecting Live API..." : "Start Live Voice"}
                </button>
              )}

              <div className="text-xs text-slate-600 flex items-center gap-2">
                {voiceStatus === "connected" ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-teal-600 inline-block" aria-hidden="true" />
                    <span className="font-medium text-teal-800">Gemini Live Connected</span>
                    <span aria-hidden="true">·</span>
                    <span>16kHz PCM / Native Barge-in</span>
                  </>
                ) : (
                  <span>Voice Standby · Mic or text turns share the same Orchestrator</span>
                )}
              </div>
            </div>

            {/* Live Mic Level Meter */}
            {voiceStatus === "connected" && (
              <div className="flex items-center gap-2 w-36" aria-label="Microphone input level">
                <Volume2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <div className="h-2 flex-1 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-transform duration-75 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.04, micLevel)})` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Transcript Feed */}
          <div className="flex-1 min-h-[380px] max-h-[520px] overflow-y-auto px-5 py-5 space-y-5">
            {context.turns.length === 0 && !interimCaller && !interimAgent ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                <p className="font-display text-base font-semibold text-slate-900">
                  Frontline Voice Desk Ready
                </p>
                <p className="text-sm text-slate-600 max-w-md mt-1.5">
                  Start a live microphone session with Gemini Live API or run a routine query below.
                  If caller frustration or complexity crosses the{" "}
                  <span className="font-mono tabular-nums text-slate-900">
                    {context.escalationThreshold.toFixed(2)}
                  </span>{" "}
                  gate, the Orchestrator hands off the full context to EscalationAgent.
                </p>
              </div>
            ) : (
              <>
                {context.turns.map((turn, idx) => {
                  const prevTurn = idx > 0 ? context.turns[idx - 1] : null;
                  const showHandoffDivider =
                    turn.speaker === "agent" &&
                    turn.agentRole === "escalation" &&
                    (!prevTurn || prevTurn.agentRole !== "escalation") &&
                    idx > 0;

                  return (
                    <React.Fragment key={turn.id}>
                      {showHandoffDivider && (
                        <div className="flex items-center gap-3 py-1">
                          <div className="h-px flex-1 bg-red-200" />
                          <span className="text-xs font-medium text-red-700 whitespace-nowrap">
                            Live A2A Hand-off · Shared Context Passed by Reference
                          </span>
                          <div className="h-px flex-1 bg-red-200" />
                        </div>
                      )}

                      <div
                        className={`flex flex-col ${
                          turn.speaker === "caller" ? "items-end" : "items-start"
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                          <span className="font-medium text-slate-700">
                            {turn.speaker === "caller"
                              ? "Caller"
                              : turn.agentRole === "escalation"
                                ? "EscalationAgent (Specialist)"
                                : "FrontAgent"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatTime(turn.ts)}</span>
                        </div>

                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed border ${
                            turn.speaker === "caller"
                              ? "bg-slate-900 text-white border-slate-900"
                              : turn.agentRole === "escalation"
                                ? "bg-red-50/60 text-slate-900 border-red-200"
                                : "bg-slate-50 text-slate-900 border-slate-200"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{turn.text}</p>

                          {turn.toolCalls && turn.toolCalls.length > 0 && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 space-y-1">
                              {turn.toolCalls.map((tc, tIdx) => (
                                <div
                                  key={`${turn.id}-tool-${tIdx}`}
                                  className="flex items-center gap-1.5 text-xs font-mono text-slate-600"
                                >
                                  <Database className="h-3 w-3 text-teal-700 shrink-0" />
                                  <span className="truncate">{summarizeToolCall(tc)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                {interimCaller && (
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-slate-500 mb-1">Caller (listening...)</span>
                    <div className="max-w-[85%] rounded-xl px-4 py-2.5 text-sm bg-slate-800/80 text-white border border-slate-700">
                      {interimCaller}
                    </div>
                  </div>
                )}

                {interimAgent && (
                  <div className="flex flex-col items-start">
                    <span className="text-xs text-slate-500 mb-1">
                      {context.activeAgent === "escalation" ? "EscalationAgent" : "FrontAgent"} (speaking...)
                    </span>
                    <div className="max-w-[85%] rounded-xl px-4 py-2.5 text-sm bg-slate-50 text-slate-800 border border-slate-200">
                      {interimAgent}
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Turn Composer & Quick Scenario Triggers */}
          <div className="border-t border-slate-200 bg-slate-50/60 px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 mr-1">Test prompts:</span>
              {QUICK_SCENARIOS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={sendingTurn}
                  onClick={() => void onSendTextTurn(item.prompt)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {textError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {textError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a caller utterance (English, Tamil, or Hindi) to test FrontAgent or trigger EscalationAgent..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
              <button
                type="submit"
                disabled={sendingTurn || !draft.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {sendingTurn ? "Routing..." : "Send Turn"}
              </button>
            </form>
          </div>
        </section>

        {/* Right Rail: Live Shared ConversationContext Inspector */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="border-b border-slate-200 pb-3.5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Shared ConversationContext
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Single source of truth passed by reference during A2A hand-off
              </p>
            </div>

            {/* Active Agent & Session Metadata */}
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Active Agent</dt>
                <dd
                  className={`font-medium flex items-center gap-1.5 ${
                    context.activeAgent === "escalation" ? "text-red-700" : "text-teal-800"
                  }`}
                >
                  <UserCheck className="h-4 w-4" />
                  <span>
                    {context.activeAgent === "escalation" ? "EscalationAgent" : "FrontAgent"}
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Session ID</dt>
                <dd className="font-mono text-xs text-slate-800 truncate max-w-[180px]">
                  {context.sessionId}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Customer</dt>
                <dd className="font-medium text-slate-900">
                  {context.customerName ?? "Unidentified"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Detected Language</dt>
                <dd className="text-slate-800">{languageLabel}</dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Recorded Turns</dt>
                <dd className="font-mono tabular-nums text-slate-900">{context.turns.length}</dd>
              </div>
            </dl>

            {/* Deterministic Sentiment Threshold Gauge */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Deterministic Sentiment Score</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    context.sentimentScore <= context.escalationThreshold
                      ? "text-red-700"
                      : context.sentimentScore < 0
                        ? "text-amber-700"
                        : "text-teal-800"
                  }`}
                >
                  {context.sentimentScore.toFixed(2)}
                </span>
              </div>

              <div className="relative h-2.5 w-full rounded-full bg-slate-100 border border-slate-200 overflow-visible">
                {/* Threshold marker line at -0.50 */}
                <div
                  className="absolute -top-1 -bottom-1 w-0.5 bg-red-600 z-10"
                  style={{ left: `${thresholdPercent}%` }}
                  title={`Escalation threshold: ${context.escalationThreshold}`}
                />
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    context.sentimentScore <= context.escalationThreshold
                      ? "bg-red-600"
                      : context.sentimentScore < 0
                        ? "bg-amber-500"
                        : "bg-teal-600"
                  }`}
                  style={{ width: `${sentimentPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>-1.00</span>
                <span className="text-red-700">Gate {context.escalationThreshold.toFixed(2)}</span>
                <span>+1.00</span>
              </div>
            </div>

            {/* Latest Inspectable Signals */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <h3 className="text-xs font-medium text-slate-700">
                Last Turn Sentiment Signals
              </h3>
              {latestSentimentPoint && latestSentimentPoint.signals.length > 0 ? (
                <ul className="space-y-1 text-xs font-mono text-slate-600">
                  {latestSentimentPoint.signals.map((sig) => (
                    <li key={sig} className="truncate">
                      · {sig}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  No escalation signals triggered yet.
                </p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
            All booking, inventory, and ticket facts are strictly queried from SQLite—never invented by the model.
          </div>
        </aside>
      </div>
    </div>
  );
};
