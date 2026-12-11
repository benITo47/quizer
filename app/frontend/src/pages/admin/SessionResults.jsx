import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';

const OPT_COLORS = { A: '#e74c3c', B: '#3498db', C: '#f39c12', D: '#27ae60' };

function AnswerCell({ answer, question }) {
  if (!answer) return <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>—</span>;

  const isCorrect = answer.is_correct === 1;
  const isWrong = answer.is_correct === 0;

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
      fontSize: '0.85rem',
      color: isCorrect ? 'var(--success)' : isWrong ? 'var(--danger)' : 'inherit',
    }}>
      {question.type === 'multiple_choice' ? (
        <span style={{
          background: OPT_COLORS[answer.answer_text] || '#ccc',
          color: '#fff', borderRadius: 4, padding: '0.1rem 0.4rem', fontWeight: 600,
        }}>{answer.answer_text}</span>
      ) : (
        <span>{answer.answer_text}</span>
      )}
      {isCorrect && ' ✓'}
      {isWrong && ' ✗'}
    </span>
  );
}

export default function SessionResults() {
  const { joinCode } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/api/admin/sessions/${joinCode}/results`)
      .then(d => setData(d))
      .catch(() => setError('Failed to load results'))
      .finally(() => setLoading(false));
  }, [joinCode]);

  if (loading) return <div className="page-wrap"><p style={{ color: 'var(--muted)' }}>Loading…</p></div>;
  if (error) return <div className="page-wrap"><p className="error-msg">{error}</p></div>;
  if (!data) return null;

  const { session, quiz, participants, questions } = data;

  // Build lookup: participantId → answer per question
  // questions[i].answers is an array of answer rows with participant_id
  const answerMap = {};
  for (const q of questions) {
    answerMap[q.id] = {};
    for (const a of q.answers) {
      answerMap[q.id][a.participant_id] = a;
    }
  }

  return (
    <div className="page-wrap" style={{ maxWidth: 900 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <button className="btn-ghost" onClick={() => navigate('/admin/sessions')} style={{ padding: '0.4rem 0.8rem' }}>
          ← Sessions
        </button>
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{quiz.title}</h2>
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: '0.1rem' }}>
            Code: <code>{joinCode}</code> · {new Date(session.created_at).toLocaleString()} · {participants.length} participant{participants.length !== 1 ? 's' : ''}
          </div>
        </div>
      </div>

      {/* Final leaderboard */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ marginBottom: '0.75rem' }}>Final Leaderboard</h3>
        {participants.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No participants</p>
        ) : (
          participants.map((p, i) => (
            <div key={p.id} style={{
              display: 'flex', alignItems: 'center', gap: '0.75rem',
              padding: '0.5rem 0.75rem', marginBottom: '0.3rem',
              borderRadius: 8, background: i === 0 ? '#fffbe6' : 'var(--bg)',
              border: '1px solid var(--border)',
            }}>
              <span style={{ fontWeight: 700, width: 28, color: i === 0 ? '#f39c12' : 'var(--muted)' }}>{i + 1}</span>
              <span style={{ flex: 1 }}>{p.nickname}</span>
              <span style={{ fontWeight: 700 }}>{p.score} pts</span>
            </div>
          ))
        )}
      </div>

      {/* Per-question breakdown */}
      <h3 style={{ marginBottom: '0.75rem' }}>Question Breakdown</h3>
      {questions.map((q, qi) => {
        const correctOpt = q.type === 'multiple_choice'
          ? q.options.find(o => o.is_correct)
          : null;
        const answered = q.answers.length;
        const correct = q.answers.filter(a => a.is_correct === 1).length;

        return (
          <div key={q.id} className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--muted)', fontSize: '0.85rem', flexShrink: 0, paddingTop: '0.1rem' }}>Q{qi + 1}</span>
              <div style={{ flex: 1 }}>
                <p style={{ margin: '0 0 0.3rem', fontWeight: 600 }}>{q.prompt}</p>
                {correctOpt && (
                  <span style={{ fontSize: '0.85rem', color: 'var(--success)' }}>
                    Correct: <strong>{correctOpt.label}. {correctOpt.text}</strong>
                  </span>
                )}
                {q.type === 'open_ended' && (
                  <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>Open-ended</span>
                )}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--muted)', flexShrink: 0 }}>
                {answered} answered{q.type === 'multiple_choice' ? ` · ${correct} correct` : ''}
              </div>
            </div>

            {/* Answers per participant */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              {participants.map(p => {
                const ans = answerMap[q.id][p.id];
                return (
                  <div key={p.id} style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem',
                    padding: '0.4rem 0.6rem', borderRadius: 6,
                    background: ans?.is_correct === 1 ? '#eafaf1' : ans?.is_correct === 0 ? '#fdf2f2' : 'var(--bg)',
                    border: '1px solid var(--border)',
                  }}>
                    <span style={{ width: 120, fontSize: '0.85rem', fontWeight: 600, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.nickname}
                    </span>
                    <div style={{ flex: 1 }}>
                      <AnswerCell answer={ans} question={q} />
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--muted)', flexShrink: 0 }}>
                      {ans ? `+${ans.points_awarded} pts` : 'no answer'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
