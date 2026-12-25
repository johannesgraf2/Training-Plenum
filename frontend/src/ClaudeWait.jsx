import React, { useState } from 'react';

// Requests of the coach that Claude answers over MCP: Claude cannot be called, so the athlete asks it to fetch them.
const openUrl = prompt => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;

/** The sentence for Claude with buttons to copy it and to open Claude. */
export function ClaudePrompt({ prompt, onStart }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(prompt); onStart?.(); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }
  return <div className="claude-prompt">
    <q>{prompt}</q>
    <div className="coach-actions"><button type="button" onClick={copy}>{copied ? 'Kopiert' : 'Satz kopieren'}</button>
      <a href={openUrl(prompt)} onClick={onStart} target="_blank" rel="noreferrer">Claude öffnen</a></div>
  </div>;
}

/** Shown while a job or chat message waits for Claude; claude is its state from the server, null between two requests. */
export default function ClaudeWait({ claude }) {
  if (!claude) return null;
  if (claude.status === 'working') return <details className="claude-wait"><summary>Claude hat die Anfrage abgeholt und arbeitet daran. Nichts passiert mehr?</summary>
    <p>Schick Claude den Satz noch einmal, dann holt es die Anfrage erneut ab:</p><ClaudePrompt prompt={claude.prompt} /></details>;
  return <div className="claude-wait"><p><strong>Wartet auf Claude.</strong> Schick Claude diesen Satz, mit der Verbindung zu Training Plēnum:</p><ClaudePrompt prompt={claude.prompt} /></div>;
}
