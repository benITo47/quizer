import { useState, createContext, useContext } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { api } from '../../api';

const AdminKeyContext = createContext('');
export const useAdminKey = () => useContext(AdminKeyContext);

export default function AdminLayout() {
  const [key, setKey] = useState(() => sessionStorage.getItem('adminKey') || '');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!key) {
    async function handleSubmit(e) {
      e.preventDefault();
      if (!input.trim()) return;
      setError('');
      setLoading(true);
      // Store temporarily so api.js can read it for the verify call
      sessionStorage.setItem('adminKey', input.trim());
      try {
        await api.post('/api/admin/verify', {});
        setKey(input.trim());
      } catch (err) {
        sessionStorage.removeItem('adminKey');
        setError('Wrong key');
      } finally {
        setLoading(false);
      }
    }

    return (
      <div className="page-center">
        <div className="card" style={{ width: '100%', maxWidth: 380, textAlign: 'center' }}>
          <h2 style={{ marginBottom: '1rem' }}>Admin Access</h2>
          <p style={{ color: 'var(--muted)', marginBottom: '1.5rem' }}>Enter the admin key to continue</p>
          <form onSubmit={handleSubmit}>
            <input
              type="text"
              autoComplete="off"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Admin key"
              style={{ marginBottom: '0.75rem' }}
              autoFocus
            />
            {error && <p className="error-msg" style={{ marginBottom: '0.5rem' }}>{error}</p>}
            <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={loading || !input.trim()}>
              {loading ? 'Checking…' : 'Enter'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <AdminKeyContext.Provider value={key}>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <nav style={{
          background: 'var(--primary)', color: '#fff',
          padding: '0.75rem 1.5rem',
          display: 'flex', alignItems: 'center', gap: '1.5rem',
        }}>
          <Link to="/admin/quizzes" style={{ color: '#fff', fontWeight: 700, fontSize: '1.1rem' }}>
            Quizer Admin
          </Link>
          <Link to="/admin/quizzes" style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.95rem' }}>
            Quizzes
          </Link>
          <Link to="/admin/sessions" style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.95rem' }}>
            Sessions
          </Link>
          <div style={{ marginLeft: 'auto' }}>
            <button
              className="btn-ghost"
              style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)', fontSize: '0.85rem', padding: '0.3rem 0.8rem' }}
              onClick={() => { sessionStorage.removeItem('adminKey'); setKey(''); }}
            >
              Logout
            </button>
          </div>
        </nav>
        <div style={{ flex: 1 }}>
          <Outlet />
        </div>
      </div>
    </AdminKeyContext.Provider>
  );
}
