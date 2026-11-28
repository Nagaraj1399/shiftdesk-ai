import React from "react";

export const ArchitectureView: React.FC = () => {
  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="font-display text-xl font-semibold text-slate-900">
          ShiftDesk AI Two-Agent Architecture
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Built by GenOS Team for real-time frontline voice operations. ShiftDesk AI pairs the{" "}
          <strong className="font-semibold text-slate-900">Gemini Live API</strong>{" "}
          (<code className="font-mono text-xs">gemini-3.8-live</code>) with an Agent2Agent (A2A)
          handoff boundary between two separate agent classes sharing a single{" "}
          <code className="font-mono text-xs">ConversationContext</code> by reference.
        </p>
      </div>

      {/* Visual Architecture Diagram */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Live Voice & Context-Preserving Hand-Off Flow
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-stretch text-sm">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="text-xs font-mono text-slate-500">01. Browser Audio</div>
            <div className="font-semibold text-slate-900">WebRTC / PCM Stream</div>
            <p className="text-xs text-slate-600">
              16kHz PCM mic capture and 24kHz gapless playback with native barge-in queue flush.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="text-xs font-mono text-slate-500">02. Orchestrator</div>
            <div className="font-semibold text-slate-900">Deterministic Gate</div>
            <p className="text-xs text-slate-600">
              Owns shared <code className="font-mono">ConversationContext</code> and evaluates sentiment threshold (-0.50) per turn.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="text-xs font-mono text-slate-500">03. Dual Agents</div>
            <div className="font-semibold text-slate-900">FrontAgent &rarr; EscalationAgent</div>
            <p className="text-xs text-slate-600">
              Separate agent classes and Live personas (`Zephyr` &rarr; `Charon`) inheriting full turn history without re-summarization.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="text-xs font-mono text-slate-500">04. Grounding</div>
            <div className="font-semibold text-slate-900">SQLite Tool Store</div>
            <p className="text-xs text-slate-600">
              Bookings, inventory, and tickets resolved via parameterized SQLite queries—zero invented records.
            </p>
          </div>
        </div>
      </section>

      {/* Architectural Guarantees */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Zero-Repeat Specialist Hand-Off
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            When the caller sentiment score drops to or below -0.50—or explicit repeat-contact frustration is detected—the Orchestrator flips the shared context flag, emits the live sidecar event, and initializes EscalationAgent with every prior caller turn, customer name, language code, and SQLite tool result intact.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Inspectable Sentiment & Grounded Data
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sentiment scores are computed deterministically outside the tool-calling model so every escalation is reproducible and auditable. Grounding fixtures cover English, Tamil, and Hindi customer rows using synthetic data only.
          </p>
        </div>
      </section>
    </div>
  );
};
