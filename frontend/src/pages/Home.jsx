import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function Home() {
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (trimmed) navigate(`/join/${trimmed}`);
  }

  return (
    <div className="page-center">
      <div className="card" style={{ width: '100%', maxWidth: 420, textAlign: 'center' }}>
        <h1 style={{ fontSize: '2.2rem', marginBottom: '0.25rem' }}>Quizer</h1>
        <p style={{ color: 'var(--muted)', marginBottom: '2rem' }}>Enter a session code to join a quiz</p>
        <form onSubmit={handleSubmit}>
          <input
            value={code}
            onChange={e => setCode(e.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={6}
            style={{ textAlign: 'center', fontSize: '1.6rem', letterSpacing: '0.3rem', marginBottom: '1rem' }}
            autoFocus
          />
          <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={!code.trim()}>
            Join
          </button>
        </form>
        <div style={{ marginTop: '1.5rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
          <a href="/admin">Admin panel</a>
        </div>
      </div>
    </div>
  );
}
