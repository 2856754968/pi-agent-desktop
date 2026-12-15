import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../hooks/useI18n";
import { ChatEffectsSettings } from "../components/ChatEffectsSettings";
import { ChatInput } from "../components/ChatInput";
import { MessageView } from "../components/MessageView";
import { ContextUsageRing } from "../components/ContextUsageRing";

import { useSidebarPeek } from "../hooks/useSidebarPeek";

function SidebarPreview() {
  const [pinned, setPinned] = useState(false);
  const peek = useSidebarPeek(!pinned && window.innerWidth > 640);
  return <>
    {peek.enabled && !peek.visible && <div className="sidebar-peek-edge" {...peek.hover} />}
    {peek.visible && <aside className="sidebar-container sidebar-peek" {...peek.hover}
      style={{ zIndex: 200, background: "var(--bg-panel)" }}>
      <button onClick={() => setPinned(true)}>Pin sidebar</button>
    </aside>}
    {pinned && <button onClick={() => setPinned(false)}>Unpin sidebar</button>}
  </>;
}

function Fixture() {
  const [messages, setMessages] = useState<{ content: string; timestamp: number }[]>([]);
  const [text, setText] = useState("Existing **Markdown**");
  const [streaming, setStreaming] = useState(true);
  const [thinking, setThinking] = useState("Line 1");
  return <I18nProvider><main>
    <SidebarPreview />
    <ChatEffectsSettings />
    <div className="chat-window" style={{ position: "relative", height: 550, display: "flex", flexDirection: "column" }}>
      <div style={{ overflow: "auto", flex: 1 }} data-transcript>
        <MessageView message={{ role: "user", content: "Historical message", timestamp: 1 }} />
        {messages.map((message, i) => <MessageView key={i} message={{ role: "user", ...message }} />)}
        <div id="stream"><MessageView isStreaming={streaming} message={{ role: "assistant", provider: "fixture", model: "fixture", content: [{ type: "text", text }], timestamp: 1 }} /></div>
        <div id="thinking-stream"><MessageView isStreaming={streaming} message={{ role: "assistant", provider: "fixture", model: "fixture", content: [{ type: "thinking", thinking }], timestamp: 1 }} /></div>
      </div>
      <ChatInput isStreaming={false} onSend={(value) => setMessages((items) => [...items, { content: value, timestamp: Date.now() }])} onAbort={() => {}}
        model={{ provider: "relay", modelId: "claude-sonnet-4-6" }}
        modelList={[
          { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", provider: "relay" },
          { id: "gpt-6", name: "GPT 6", provider: "openai" },
          ...Array.from({ length: 7 }, (_, i) => ({ id: `relay-${i}`, name: `Relay ${i}`, provider: "relay" })),
        ]}
        onModelChange={() => {}} />
    </div>
    <div id="context"><ContextUsageRing contextUsage={{ percent: 72, contextWindow: 200000, tokens: 144000 }} /></div>
    <div id="unknown-context"><ContextUsageRing contextUsage={{ percent: null, contextWindow: 200000, tokens: null }} /></div>
    <button onClick={() => setText((value) => value + " 新到的文字")}>Append stream</button>
    <button onClick={() => setThinking((value) => value + "\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6")}>Append thinking</button>
    <button onClick={() => setStreaming(false)}>Finish stream</button>
  </main></I18nProvider>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
