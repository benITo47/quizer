import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';

const LABELS = ['A', 'B', 'C', 'D'];

function emptyQuestion(type) {
  return {
    _key: Date.now() + Math.random(),
    type,
    prompt: '',
    time_limit_s: 30,
    image_url: '',
    options: type === 'multiple_choice'
      ? LABELS.map(l => ({ label: l, text: '', is_correct: false }))
      : [],
    isNew: true,
  };
}

function QuestionCard({ q, idx, onChange, onDelete, onMoveUp, onMoveDown, isFirst, isLast }) {
  function updateOption(label, field, value) {
    onChange({
      ...q,
      options: q.options.map(o =>
        o.label === label
          ? { ...o, [field]: value }
          : field === 'is_correct'
          ? { ...o, is_correct: false }
          : o
      ),
    });
  }

  return (
    <div className="card" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--primary)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--muted)' }}>Q{idx + 1}</span>
        <span className="badge" style={{ fontSize: '0.72rem', background: q.type === 'multiple_choice' ? 'var(--primary)' : 'var(--warning)' }}>
          {q.type === 'multiple_choice' ? 'Multiple Choice' : 'Open-ended'}
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.3rem' }}>
          <button className="btn-ghost" style={{ padding: '0.3rem 0.6rem', fontSize: '0.85rem' }} onClick={onMoveUp} disabled={isFirst}>↑</button>
          <button className="btn-ghost" style={{ padding: '0.3rem 0.6rem', fontSize: '0.85rem' }} onClick={onMoveDown} disabled={isLast}>↓</button>
          <button className="btn-danger" style={{ padding: '0.3rem 0.6rem', fontSize: '0.85rem' }} onClick={onDelete}>✕</button>
        </div>
      </div>

      <div style={{ marginBottom: '0.75rem' }}>
        <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>Question</label>
        <textarea
          rows={2}
          value={q.prompt}
          onChange={e => onChange({ ...q, prompt: e.target.value })}
          placeholder="Enter question text..."
          style={{ resize: 'vertical' }}
        />
      </div>

      <div style={{ marginBottom: '0.75rem' }}>
        <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>Time limit (seconds)</label>
        <input
          type="number"
          min={5}
          max={300}
          value={q.time_limit_s}
          onChange={e => onChange({ ...q, time_limit_s: Number(e.target.value) })}
          style={{ maxWidth: 120 }}
        />
      </div>

      <div style={{ marginBottom: q.type === 'multiple_choice' ? '0.75rem' : 0 }}>
        <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>Image URL (optional)</label>
        <input
          type="url"
          value={q.image_url || ''}
          onChange={e => onChange({ ...q, image_url: e.target.value })}
          placeholder="https://example.com/image.jpg"
        />
        {q.image_url && (
          <img
            src={q.image_url}
            alt="preview"
            style={{ marginTop: '0.5rem', maxHeight: 120, maxWidth: '100%', borderRadius: 6, objectFit: 'contain', border: '1px solid var(--border)' }}
            onError={e => { e.target.style.display = 'none'; }}
          />
        )}
      </div>

      {q.type === 'multiple_choice' && (
        <div>
          <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.5rem' }}>
            Options — select the correct answer
          </label>
          {q.options.map(opt => (
            <div key={opt.label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 700, color: '#fff', flexShrink: 0,
                background: { A: 'var(--opt-a)', B: 'var(--opt-b)', C: 'var(--opt-c)', D: 'var(--opt-d)' }[opt.label],
              }}>{opt.label}</div>
              <input
                value={opt.text}
                onChange={e => updateOption(opt.label, 'text', e.target.value)}
                placeholder={`Option ${opt.label}`}
                style={{ flex: 1 }}
              />
              <input
                type="radio"
                name={`correct-${q._key || q.id}`}
                checked={opt.is_correct}
                onChange={() => updateOption(opt.label, 'is_correct', true)}
                title="Mark as correct"
                style={{ width: 'auto', accentColor: 'var(--success)' }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Asks Gemini (POST /api/admin/ai/generate-quiz) for questions and appends them as editable drafts.
function AiGenerator({ onGenerated }) {
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setError('');
    try {
      onGenerated(await api.post('/api/admin/ai/generate-quiz', { topic, count, difficulty }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid var(--primary)' }}>
      <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>
        ✨ Generate questions with AI (Gemini)
      </label>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input
          value={topic}
          onChange={e => setTopic(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && topic.trim().length >= 3 && !busy && generate()}
          placeholder="Topic, e.g. Google Cloud basics"
          maxLength={300}
          style={{ flex: '1 1 240px' }}
        />
        <select value={count} onChange={e => setCount(Number(e.target.value))} style={{ width: 'auto' }} aria-label="Number of questions">
          {[3, 5, 8, 10].map(n => <option key={n} value={n}>{n} questions</option>)}
        </select>
        <select value={difficulty} onChange={e => setDifficulty(e.target.value)} style={{ width: 'auto' }} aria-label="Difficulty">
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <button className="btn-primary" onClick={generate} disabled={busy || topic.trim().length < 3}>
          {busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
      {error && <p className="error-msg" style={{ marginTop: '0.5rem' }}>{error}</p>}
      <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.5rem' }}>
        Check the generated questions before you save. AI can make mistakes.
      </p>
    </div>
  );
}

export default function QuizEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEdit) return;
    api.get(`/api/admin/quizzes/${id}`)
      .then(data => {
        setTitle(data.title);
        setQuestions(data.questions.map(q => ({
          ...q,
          _key: q.id,
          image_url: q.image_url || '',
          options: q.options || [],
        })));
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  function addQuestion(type) {
    setQuestions(qs => [...qs, emptyQuestion(type)]);
  }

  function updateQuestion(idx, updated) {
    setQuestions(qs => qs.map((q, i) => i === idx ? updated : q));
  }

  function deleteQuestion(idx) {
    setQuestions(qs => qs.filter((_, i) => i !== idx));
  }

  function moveQuestion(idx, dir) {
    setQuestions(qs => {
      const arr = [...qs];
      const swap = idx + dir;
      [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
      return arr;
    });
  }

  async function handleSave() {
    if (!title.trim()) return setError('Quiz title is required');
    setSaving(true);
    setError('');
    try {
      let quizId = id;
      if (!isEdit) {
        const quiz = await api.post('/api/admin/quizzes', { title });
        quizId = quiz.id;
      } else {
        await api.put(`/api/admin/quizzes/${id}`, { title });
        // Delete all existing questions and re-add (simple approach)
        const existing = await api.get(`/api/admin/quizzes/${id}`);
        for (const q of existing.questions) {
          await api.delete(`/api/admin/questions/${q.id}`);
        }
      }

      for (const q of questions) {
        await api.post(`/api/admin/quizzes/${quizId}/questions`, {
          type: q.type,
          prompt: q.prompt,
          time_limit_s: q.time_limit_s,
          image_url: q.image_url || null,
          options: q.type === 'multiple_choice' ? q.options : undefined,
        });
      }

      navigate('/admin/quizzes');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="spinner" style={{ margin: '4rem auto' }} />;

  return (
    <div className="page-wrap" style={{ maxWidth: 720 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
        <button className="btn-ghost" onClick={() => navigate('/admin/quizzes')} style={{ padding: '0.4rem 0.8rem' }}>← Back</button>
        <h2 style={{ flex: 1 }}>{isEdit ? 'Edit Quiz' : 'New Quiz'}</h2>
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save Quiz'}
        </button>
      </div>

      {error && <p className="error-msg" style={{ marginBottom: '1rem' }}>{error}</p>}

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <label style={{ fontSize: '0.85rem', color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>Quiz Title</label>
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="e.g. JavaScript Basics"
          autoFocus={!isEdit}
        />
      </div>

      <AiGenerator
        onGenerated={quiz => {
          if (!title.trim()) setTitle(quiz.title);
          setQuestions(qs => [...qs, ...quiz.questions.map(q => ({ ...q, _key: Date.now() + Math.random(), image_url: '', isNew: true }))]);
        }}
      />

      {questions.map((q, idx) => (
        <QuestionCard
          key={q._key || q.id || idx}
          q={q}
          idx={idx}
          onChange={updated => updateQuestion(idx, updated)}
          onDelete={() => deleteQuestion(idx)}
          onMoveUp={() => moveQuestion(idx, -1)}
          onMoveDown={() => moveQuestion(idx, 1)}
          isFirst={idx === 0}
          isLast={idx === questions.length - 1}
        />
      ))}

      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
        <button className="btn-ghost" onClick={() => addQuestion('multiple_choice')}>+ Multiple Choice</button>
        <button className="btn-ghost" onClick={() => addQuestion('open_ended')}>+ Open-ended</button>
      </div>
    </div>
  );
}
