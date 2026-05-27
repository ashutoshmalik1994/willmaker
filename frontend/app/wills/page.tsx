'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, clearToken, getToken } from '@/lib/api';

interface WillRow {
  id: string;
  fullName: string | null;
  status: 'draft' | 'completed';
  updatedAt: string;
}

export default function WillsPage() {
  const router = useRouter();
  const [wills, setWills] = useState<WillRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    api
      .listWills()
      .then(setWills)
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, [router]);

  async function startNew() {
    const { id } = await api.createWill();
    router.push(`/wills/${id}`);
  }

  function logout() {
    clearToken();
    router.replace('/login');
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">
          Lawyered <small>Will Maker</small>
        </div>
        <button className="btn-ghost" onClick={logout} style={{ color: '#faf8f3' }}>
          Sign out
        </button>
      </div>

      <div className="container">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
          }}
        >
          <h2 style={{ fontSize: 22 }}>Your wills</h2>
          <button className="btn-primary" onClick={startNew}>
            + Start a new will
          </button>
        </div>

        {loading && <p>Loading…</p>}

        {!loading && wills.length === 0 && (
          <p style={{ color: '#6b6b6b' }}>
            You have no wills yet. Start one above.
          </p>
        )}

        {wills.map((w) => (
          <div
            key={w.id}
            className="will-row"
            onClick={() => router.push(`/wills/${w.id}`)}
            style={{ cursor: 'pointer' }}
          >
            <div>
              <div style={{ fontSize: 16 }}>
                {w.fullName || 'Untitled will'}
              </div>
              <div style={{ fontSize: 12, color: '#6b6b6b' }}>
                Updated {new Date(w.updatedAt).toLocaleString()}
              </div>
            </div>
            <span className={`badge ${w.status}`}>{w.status}</span>
          </div>
        ))}
      </div>
    </>
  );
}
