import React from "react";
import { ArrowRight, Database, ShieldAlert } from "lucide-react";
import type { ConversationContextSnapshot } from "../types";

interface HandoffTraceViewProps {
  context: ConversationContextSnapshot;
  onGoToConsole: () => void;
}

export const HandoffTraceView: React.FC<HandoffTraceViewProps> = ({
  context,
  onGoToConsole,
}) => {
  const allToolCalls = context.turns.flatMap((t) =>
    (t.toolCalls ?? []).map((tc) => ({
      turnId: t.id,
      agentRole: t.agentRole ?? "front",
      ...tc,
    }))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-slate-900">
          Session Handoff & Tool Provenance Trace
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Audit log of sentiment evaluations, SQLite grounding tool calls, and the exact context object transferred from FrontAgent to EscalationAgent.
        </p>
      </div>

      {context.turns.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="font-display text-base font-semibold text-slate-900">
            No turns recorded in this session yet
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Run a routine lookup or escalation scenario in the Live Console to inspect the real-time A2A hand-off trace and SQLite provenance here.
          </p>
          <button
            type="button"
            onClick={onGoToConsole}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Open Live Console
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sentiment & Escalation Timeline */}
          <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sentiment Gate Timeline
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Threshold {context.escalationThreshold.toFixed(2)}
              </span>
            </div>

            {context.escalated && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-900">
                <ShieldAlert className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Escalation Triggered</div>
                  <div className="text-red-800 mt-0.5">{context.escalationReason}</div>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {context.sentimentHistory.map((pt, idx) => (
                <div key={`${pt.ts}-${idx}`} className="py-3 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-slate-800">
                      Turn {idx + 1} Evaluation
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {pt.signals.length > 0 ? pt.signals.join(" · ") : "neutral_baseline"}
                    </div>
                  </div>
                  <div
                    className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      pt.score <= context.escalationThreshold ? "text-red-700" : "text-slate-900"
                    }`}
                  >
                    {pt.score.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Grounded SQLite Tool Provenance */}
          <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                SQLite Tool Provenance
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {allToolCalls.length} query(s)
              </span>
            </div>

            {allToolCalls.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No SQLite tool calls executed in this session yet.
              </p>
            ) : (
              <div className="space-y-3">
                {allToolCalls.map((tc, idx) => (
                  <div
                    key={`${tc.turnId}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-900">
                        <Database className="h-3.5 w-3.5 text-teal-700" />
                        {tc.name}
                      </span>
                      <span className="text-slate-500">
                        {tc.agentRole === "escalation" ? "EscalationAgent" : "FrontAgent"}
                      </span>
                    </div>
                    <pre className="text-[11px] font-mono text-slate-700 overflow-x-auto whitespace-pre-wrap">
                      Args: {JSON.stringify(tc.args)}
                      {"\n"}
                      Result: {JSON.stringify(tc.result, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
