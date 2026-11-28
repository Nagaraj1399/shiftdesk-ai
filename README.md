# ShiftDesk AI

**ShiftDesk AI** is a real-time frontline voice operations agent built with the **Gemini Live API** (`gemini-3.8-live`) and a live **Agent2Agent (A2A) hand-off** between two separate agent classes (`FrontAgent` and `EscalationAgent`) sharing a single typed `ConversationContext` object.

Built by **GenOS Team** · MIT License

## Key Capabilities

- **Gemini Live API Voice Loop**: Bidirectional 16kHz PCM mic capture and 24kHz gapless audio playback over WebSockets with native barge-in interruption handling and live input/output transcription.
- **Zero-Repeat Specialist Hand-Off**: When deterministic sentiment scoring crosses `-0.50` (or repeat-contact frustration is detected), the `Orchestrator` passes `ConversationContext` by reference to `EscalationAgent`, immediately lighting up the `ESCALATED → Specialist Agent` banner and continuing the call with full history intact.
- **SQLite Enterprise Grounding**: Bookings, inventory SKUs, and support tickets live in a local SQLite database (`data/shiftdesk.db`) seeded with synthetic English, Tamil, and Hindi customer records—every factual claim traces to a real database row.
- **Graceful Disconnect Recovery**: WebSocket drops emit explicit disconnect errors and expose an immediate one-click reconnect control.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `GEMINI_API_KEY` in your environment or `.env` (see `.env.example`).
3. Start the full-stack server on port 3000:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.
