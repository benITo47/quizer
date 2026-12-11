import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';

export default function JoinPage() {
  const { joinCode } = useParams();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleJoin(e) {
    e.preventDefault();
    if (!nickname.trim()) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.post(`/api/sessions/${joinCode}/join`, { nickname: nickname.trim() });
      sessionStorage.setItem(`participant_${joinCode}`, JSON.stringify({
        participantId: data.participantId,
        nickname: data.nickname,
      }));
      navigate(`/play/${joinCode}`);
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  }

  return (
    <div className="page-center">
      <div className="card" style={{ width: '100%', maxWidth: 420, textAlign: 'center' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.25rem' }}>Joining session</div>
        <div style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: '0.3rem', color: 'var(--primary)', marginBottom: '1.5rem' }}>
          {joinCode}
        </div>
        <form onSubmit={handleJoin}>
          <input
            value={nickname}
            onChange={e => setNickname(e.target.value)}
            placeholder="Your nickname"
            maxLength={30}
            style={{ marginBottom: '0.5rem', textAlign: 'center', fontSize: '1.1rem' }}
            autoFocus
          />
          {error && <p className="error-msg" style={{ marginBottom: '0.5rem' }}>{error}</p>}
          <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={loading || !nickname.trim()}>
            {loading ? 'Joining…' : 'Join'}
          </button>
        </form>
      </div>
    </div>
  );
}
