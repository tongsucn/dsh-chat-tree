/**
 * v0 Tree view: a skeleton tab that verifies the whole wiring — slot
 * registration, session standard kit, and the chatTree Remote RPC — before
 * the real tree renderer lands in phase 2.
 */
import { useState } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeAskRequest, ChatTreeAskResult } from '../types/types.ts';

/** Business props provided by the registration inject factory. */
export interface TreeViewInjected {
  ask: (request: ChatTreeAskRequest) => Promise<RemoteResult<ChatTreeAskResult>>;
}

export type TreeViewProps = ConvViewProps & TreeViewInjected;

const styles: Record<string, React.CSSProperties> = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '16px',
    fontFamily: 'var(--dsw-font-sans, system-ui, sans-serif)',
    color: 'var(--dsw-alias-text-1, #1a1a1a)',
  },
  title: { margin: 0, fontSize: '15px', fontWeight: 600 },
  row: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
  input: {
    flex: 1,
    minWidth: '160px',
    padding: '6px 8px',
    borderRadius: '6px',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    background: 'var(--dsw-alias-bg-input, #fff)',
    color: 'inherit',
  },
  button: {
    padding: '6px 12px',
    borderRadius: '6px',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    background: 'var(--dsw-alias-bg-raised, #f5f5f5)',
    cursor: 'pointer',
  },
  pre: {
    margin: 0,
    padding: '8px',
    borderRadius: '6px',
    background: 'var(--dsw-alias-bg-muted, #f0f0f0)',
    fontSize: '12px',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all',
  },
};

export function TreeView({ useSession, ask }: TreeViewProps): React.JSX.Element {
  const sessionId = useSession((snapshot) => snapshot.sessionId);
  const [question, setQuestion] = useState('');
  const [status, setStatus] = useState<'idle' | 'busy' | 'ok' | 'error'>('idle');
  const [lastResult, setLastResult] = useState('');

  const busy = status === 'busy';

  const run = async (): Promise<void> => {
    if (!sessionId || busy) return;
    setStatus('busy');
    setLastResult('');
    try {
      const result = await ask({ sessionId, anchor: null, question: question || '(empty v0 test)' });
      setLastResult(JSON.stringify(result, null, 2));
      setStatus('ok');
    } catch (error) {
      setLastResult(String(error));
      setStatus('error');
    }
  };

  return (
    <div style={styles.root}>
      <h3 style={styles.title}>🌳 Chat Tree — v0 skeleton</h3>
      <div style={styles.row}>
        <span>Session:</span>
        <code>{sessionId ?? '(none)'}</code>
      </div>
      <div style={styles.row}>
        <input
          style={styles.input}
          value={question}
          placeholder="Test question…"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) void run();
          }}
        />
        <button style={styles.button} disabled={!sessionId || busy} onClick={() => void run()}>
          {busy ? 'Calling…' : 'Call chatTree.ask (RPC test)'}
        </button>
      </div>
      <pre style={styles.pre}>{lastResult || 'No call yet.'}</pre>
      <p style={{ margin: 0, fontSize: '12px', opacity: 0.7 }}>
        Phase 0 skeleton: verifies slot registration + Remote RPC wiring. The tree renderer lands in phase 2.
      </p>
    </div>
  );
}
