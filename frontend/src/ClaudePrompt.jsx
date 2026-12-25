import React, { useState } from 'react';

// Requests of the coach that Claude answers over MCP: Claude cannot be called, so the athlete asks it to fetch them.
const openUrl = prompt => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;

/** The sentence for Claude with buttons to copy it and to open Claude. */
export function ClaudePrompt({ prompt, onStart }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      onStart?.(); setManual(false); setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); setManual(true); }
  }
  return <div className="claude-prompt">
    <q>{prompt}</q>
    {manual && <p role="status">Bitte markiere und kopiere den Auftrag von Hand oder öffne ihn direkt in Claude.</p>}
    <div className="coach-actions"><button type="button" onClick={copy}>{copied ? 'Kopiert' : 'Auftrag kopieren'}</button>
      <a href={openUrl(prompt)} onClick={onStart} target="_blank" rel="noreferrer">Claude öffnen</a></div>
  </div>;
}
