import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';

export default function QuizList() {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/api/admin/quizzes')
      .then(setQuizzes)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function handleDelete(id) {
    if (!confirm('Delete this quiz?')) return;
    try {
      await api.delete(`/api/admin/quizzes/${id}`);
      setQuizzes(q => q.filter(x => x.id !== id));
    } catch (e) {
      alert(e.message);
    }
  }

  async function handleStart(id) {
    setStarting(id);
    try {
      const { joinCode } = await api.post(`/api/admin/quizzes/${id}/sessions`);
      navigate(`/admin/sessions/${joinCode}`);
    } catch (e) {
      alert(e.message);
      setStarting(null);
    }
  }

  if (loading) return <div className="spinner" style={{ margin: '4rem auto' }} />;

  return (
    <div className="page-wrap">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <h2>Quizzes</h2>
        <Link to="/admin/quizzes/new">
          <button className="btn-primary">+ New Quiz</button>
        </Link>
      </div>

      {error && <p className="error-msg">{error}</p>}

      {quizzes.length === 0 && !error && (
        <div className="card" style={{ textAlign: 'center', padding: '3rem', color: 'var(--muted)' }}>
          No quizzes yet. Create your first one!
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {quizzes.map(q => (
          <div key={q.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: '1.05rem' }}>{q.title}</div>
              <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
                Created {new Date(q.created_at).toLocaleDateString()}
              </div>
            </div>
            <Link to={`/admin/quizzes/${q.id}/edit`}>
              <button className="btn-ghost" style={{ fontSize: '0.9rem' }}>Edit</button>
            </Link>
            <button
              className="btn-primary"
              style={{ fontSize: '0.9rem' }}
              onClick={() => handleStart(q.id)}
              disabled={starting === q.id}
            >
              {starting === q.id ? 'Starting…' : 'Start Session'}
            </button>
            <button
              className="btn-danger"
              style={{ fontSize: '0.9rem' }}
              onClick={() => handleDelete(q.id)}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
