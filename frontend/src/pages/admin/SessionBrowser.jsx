import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';

export default function SessionBrowser() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/admin/sessions')
      .then(data => setSessions(data))
      .catch(() => setError('Failed to load sessions'))
      .finally(() => setLoading(false));
  }, []);

  function statusBadge(status) {
    const colors = { lobby: '#f39c12', active: '#27ae60', finished: '#7f8c8d' };
    return (
      <span style={{
        background: colors[status] || '#ccc', color: '#fff',
        borderRadius: 99, padding: '0.15rem 0.6rem', fontSize: '0.78rem', fontWeight: 600,
      }}>{status}</span>
    );
  }

  return (
    <div className="page-wrap" style={{ maxWidth: 760 }}>
      <h2 style={{ marginBottom: '1.5rem' }}>Session Archive</h2>

      {error && <p className="error-msg" style={{ marginBottom: '1rem' }}>{error}</p>}

      {loading ? (
        <p style={{ color: 'var(--muted)' }}>Loading…</p>
      ) : sessions.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: '2rem' }}>
          No sessions yet. Start a quiz to create one.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {sessions.map(s => (
            <div
              key={s.id}
              className="card"
              style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', transition: 'box-shadow 0.15s' }}
              onClick={() => navigate(`/admin/sessions/${s.join_code}/results`)}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: '0.2rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.quiz_title}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
                  Code: <code style={{ background: 'var(--bg)', padding: '0.1rem 0.4rem', borderRadius: 4 }}>{s.join_code}</code>
                  {' · '}{s.participant_count} participant{s.participant_count !== 1 ? 's' : ''}
                  {' · '}{new Date(s.created_at).toLocaleString()}
                </div>
              </div>
              <div style={{ flexShrink: 0 }}>{statusBadge(s.status)}</div>
              <span style={{ color: 'var(--muted)', fontSize: '1.2rem', flexShrink: 0 }}>›</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
