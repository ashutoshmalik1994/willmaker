'use client';

/**
 * The will-builder page (Part 6).
 *
 * Split into two halves:
 *   LEFT  -- the chat with the AI interviewer
 *   RIGHT -- a live preview that fills in from real backend data
 *
 * Every interview turn returns the refreshed will + validity report,
 * so the preview always shows true state -- nothing is hard-coded.
 */

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, downloadDocument, getToken } from '@/lib/api';
import WillPreview, { ValidityReport, WillView } from './WillPreview';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export default function BuilderPage() {
  const router = useRouter();
  const params = useParams();
  const willId = params.id as string;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [will, setWill] = useState<WillView | null>(null);
  const [validity, setValidity] = useState<ValidityReport | null>(null);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const messagesEnd = useRef<HTMLDivElement>(null);

  // load the interview state once on mount
  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    api
      .getInterview(willId)
      .then((res) => {
        setMessages(res.messages || []);
        setWill(res.will);
        setValidity(res.validity);
      })
      .catch((e) => setNotice(e.message || 'Could not load this will'))
      .finally(() => setLoading(false));
  }, [willId, router]);

  // keep the chat scrolled to the newest message
  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  async function send() {
    const text = input.trim();
    if (!text || thinking) return;
    setInput('');
    setNotice('');
    // optimistic: show the user message immediately
    setMessages((m) => [...m, { role: 'user', content: text }]);
    setThinking(true);
    try {
      const res = await api.sendMessage(willId, text);
      setMessages(res.messages || []);
      setWill(res.will);
      setValidity(res.validity);
    } catch (e: any) {
      setNotice(e.message || 'The interview hit an error — please retry.');
    } finally {
      setThinking(false);
    }
  }

  async function completeAndDownload() {
    setNotice('');
    try {
      const res = await api.complete(willId);
      setWill(res.will);
      setValidity(res.validity);
      await downloadDocument(willId);
    } catch (e: any) {
      // backend returns the validity report explaining what blocks it
      setNotice(
        e.body?.message ||
          e.message ||
          'The will is not ready to be completed yet.',
      );
    }
  }

  if (loading) {
    return (
      <div className="auth-wrap">
        <p>Loading your will…</p>
      </div>
    );
  }

  const ready = validity?.canComplete ?? false;

  return (
    <>
      <div className="topbar">
        <div className="brand">
          Lawyered <small>Will Maker</small>
        </div>
        <button
          className="btn-ghost"
          style={{ color: '#faf8f3' }}
          onClick={() => router.push('/wills')}
        >
          ← All wills
        </button>
      </div>

      <div className="builder">
        {/* ---------- LEFT: chat ---------- */}
        <div className="pane chat">
          <div className="pane-head">AI Interview</div>
          <div className="messages">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.content}
              </div>
            ))}
            {thinking && <div className="thinking">The interviewer is thinking…</div>}
            <div ref={messagesEnd} />
          </div>

          {notice && (
            <div
              className="issue error"
              style={{ margin: '0 14px 8px', fontFamily: 'sans-serif' }}
            >
              {notice}
            </div>
          )}

          <div className="composer">
            <textarea
              rows={2}
              placeholder="Type your answer…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className="btn-primary" onClick={send} disabled={thinking}>
              Send
            </button>
          </div>
        </div>

        {/* ---------- RIGHT: live preview ---------- */}
        <div className="pane">
          <div
            className="pane-head"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>Live Will Preview</span>
            <button
              className="btn-primary"
              disabled={!ready}
              onClick={completeAndDownload}
              title={
                ready
                  ? 'Complete and download the will'
                  : 'Finish the will before downloading'
              }
              style={{ padding: '6px 12px', fontSize: 13 }}
            >
              {will?.status === 'completed'
                ? 'Download PDF'
                : 'Complete & Download'}
            </button>
          </div>
          {will && validity && (
            <WillPreview will={will} validity={validity} />
          )}
        </div>
      </div>
    </>
  );
}
