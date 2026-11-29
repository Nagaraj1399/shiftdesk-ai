import { useCallback, useEffect, useRef, useState } from "react";
import { LiveConsole } from "./components/LiveConsole";
import { GroundingDbView } from "./components/GroundingDbView";
import { HandoffTraceView } from "./components/HandoffTraceView";
import { ArchitectureView } from "./components/ArchitectureView";
import { VoiceAudioEngine } from "./lib/audioClient";
import type { ConversationContextSnapshot, GroundingData } from "./types";

type NavView = "console" | "grounding" | "trace" | "architecture";

function createInitialSessionId(): string {
  return `call-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyContext(sessionId: string): ConversationContextSnapshot {
  return {
    sessionId,
    turns: [],
    customerName: null,
    detectedLanguage: "en",
    sentimentScore: 0,
    sentimentHistory: [],
    escalated: false,
    escalationReason: null,
    escalatedAt: null,
    activeAgent: "front",
    escalationThreshold: -0.5,
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>("console");
  const [sessionId, setSessionId] = useState<string>(() => createInitialSessionId());
  const [context, setContext] = useState<ConversationContextSnapshot>(() =>
    createEmptyContext(sessionId)
  );

  // Voice WebSocket & Audio state
  const [voiceStatus, setVoiceStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [interimCaller, setInterimCaller] = useState("");
  const [interimAgent, setInterimAgent] = useState("");

  // Text turn state
  const [sendingTurn, setSendingTurn] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);

  // Grounding DB state
  const [groundingData, setGroundingData] = useState<GroundingData | null>(null);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<VoiceAudioEngine | null>(null);
  const intentionalCloseRef = useRef(false);

  const fetchGrounding = useCallback(async () => {
    setGroundingLoading(true);
    setGroundingError(null);
    try {
      const resp = await fetch("/api/grounding/all");
      if (!resp.ok) {
        throw new Error(`Failed to fetch SQLite data (${resp.status})`);
      }
      const data = (await resp.json()) as GroundingData;
      setGroundingData(data);
    } catch (err) {
      setGroundingError(err instanceof Error ? err.message : "Failed to load grounding database");
    } finally {
      setGroundingLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGrounding();
  }, [fetchGrounding]);

  const stopVoice = useCallback(() => {
    intentionalCloseRef.current = true;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.stop();
      audioRef.current = null;
    }
    setVoiceStatus("idle");
    setMicLevel(0);
    setInterimCaller("");
    setInterimAgent("");
  }, []);

  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      wsRef.current?.close();
      audioRef.current?.stop();
    };
  }, []);

  const startVoice = useCallback(async () => {
    stopVoice();
    intentionalCloseRef.current = false;
    setVoiceStatus("connecting");
    setVoiceError(null);

    const engine = new VoiceAudioEngine();
    audioRef.current = engine;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws/voice/${encodeURIComponent(sessionId)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = async () => {
      try {
        await engine.startCapture(
          (base64Audio) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ audio: base64Audio }));
            }
          },
          (level) => {
            setMicLevel(level);
          }
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Microphone access denied or unavailable in this browser.";
        intentionalCloseRef.current = true;
        ws.close();
        engine.stop();
        audioRef.current = null;
        setVoiceStatus("error");
        setVoiceError(msg);
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type?: string;
          audio?: string;
          text?: string;
          error?: string;
          message?: string;
          context?: ConversationContextSnapshot;
        };

        if (msg.type === "ready") {
          setVoiceStatus("connected");
          if (msg.context) setContext(msg.context);
          return;
        }

        if (msg.type === "audio" && msg.audio) {
          engine.enqueueOutputChunk(msg.audio);
          (window as unknown as Record<string, unknown>).__shiftdeskAudioDebug = {
            activeSources: engine.getActiveSourceCount(),
            bargeInCount: engine.getBargeInCount(),
          };
          return;
        }

        if (msg.type === "interrupted") {
          engine.clearOutputQueue();
          (window as unknown as Record<string, unknown>).__shiftdeskAudioDebug = {
            activeSources: engine.getActiveSourceCount(),
            bargeInCount: engine.getBargeInCount(),
          };
          setInterimAgent("");
          return;
        }

        if (msg.type === "interim_caller") {
          setInterimCaller(msg.text ?? "");
          return;
        }

        if (msg.type === "interim_agent") {
          setInterimAgent(msg.text ?? "");
          return;
        }

        if (msg.type === "tool_activity" && msg.context) {
          setContext(msg.context);
          void fetchGrounding();
          return;
        }

        if (msg.type === "sidecar") {
          if (msg.context) {
            setContext(msg.context);
          }
          setInterimCaller("");
          setInterimAgent("");
          void fetchGrounding();

          if (msg.error === "disconnected") {
            intentionalCloseRef.current = true;
            engine.stop();
            audioRef.current = null;
            setVoiceStatus("error");
            setVoiceError(msg.message ?? "Live voice session disconnected.");
          }
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    ws.onerror = () => {
      if (!intentionalCloseRef.current) {
        engine.stop();
        audioRef.current = null;
        setVoiceStatus("error");
        setVoiceError("WebSocket connection error during live voice session.");
      }
    };

    ws.onclose = () => {
      if (!intentionalCloseRef.current) {
        engine.stop();
        audioRef.current = null;
        setVoiceStatus("error");
        setVoiceError((prev) => prev ?? "Voice WebSocket connection closed unexpectedly.");
      }
      wsRef.current = null;
    };
  }, [sessionId, stopVoice, fetchGrounding]);

  const handleSendTextTurn = useCallback(
    async (text: string) => {
      setTextError(null);

      // If voice session is connected, stream text directly into the live session
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ text }));
        return;
      }

      setSendingTurn(true);
      try {
        const resp = await fetch(`/api/session/${encodeURIComponent(sessionId)}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        const payload = (await resp.json()) as {
          error?: string;
          context?: ConversationContextSnapshot;
        };

        if (!resp.ok) {
          throw new Error(payload.error ?? `Request failed (${resp.status})`);
        }

        if (payload.context) {
          setContext(payload.context);
        }
        void fetchGrounding();
      } catch (err) {
        setTextError(err instanceof Error ? err.message : "Failed to send caller turn.");
      } finally {
        setSendingTurn(false);
      }
    },
    [sessionId, fetchGrounding]
  );

  const handleNewSession = useCallback(async () => {
    stopVoice();
    setTextError(null);
    setVoiceError(null);
    const nextId = createInitialSessionId();
    setSessionId(nextId);
    setContext(createEmptyContext(nextId));
    try {
      await fetch(`/api/session/${encodeURIComponent(nextId)}/reset`, {
        method: "POST",
      });
    } catch {
      // client state is already reset
    }
  }, [stopVoice]);

  const navItems: Array<{ id: NavView; label: string }> = [
    { id: "console", label: "Live Console" },
    { id: "grounding", label: "Grounding DB" },
    { id: "trace", label: "Handoff Trace" },
    { id: "architecture", label: "Architecture" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#console"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("console");
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ShiftDesk AI
          </a>

          {/* Zone 2: 4 single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    if (item.id === "grounding") {
                      void fetchGrounding();
                    }
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "border-teal-700 text-slate-900"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleNewSession()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Call Session
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex md:hidden border-t border-slate-100 px-6 py-2 gap-4 overflow-x-auto text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === item.id ? "text-teal-800 font-semibold" : "text-slate-600"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {activeView === "console" && (
          <LiveConsole
            context={context}
            voiceStatus={voiceStatus}
            voiceError={voiceError}
            micLevel={micLevel}
            interimCaller={interimCaller}
            interimAgent={interimAgent}
            sendingTurn={sendingTurn}
            textError={textError}
            onStartVoice={() => void startVoice()}
            onStopVoice={stopVoice}
            onSendTextTurn={handleSendTextTurn}
          />
        )}

        {activeView === "grounding" && (
          <GroundingDbView
            data={groundingData}
            loading={groundingLoading}
            error={groundingError}
            onRefresh={() => void fetchGrounding()}
          />
        )}

        {activeView === "trace" && (
          <HandoffTraceView
            context={context}
            onGoToConsole={() => setActiveView("console")}
          />
        )}

        {activeView === "architecture" && <ArchitectureView />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>ShiftDesk AI · GenOS Team</span>
          <span>MIT License · Synthetic Grounding Fixtures</span>
        </div>
      </footer>
    </div>
  );
}
