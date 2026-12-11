import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import socket from '../../socket';
import { useAdminKey } from './AdminLayout';

const OPT_COLORS = { A: '#e74c3c', B: '#3498db', C: '#f39c12', D: '#27ae60' };

function Leaderboard({ entries }) {
  return (
    <div>
      {entries.length === 0 && <p style={{ color: 'var(--muted)' }}>No scores yet</p>}
      {entries.map((e, i) => (
        <div key={e.id || e.nickname} style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem',
          padding: '0.6rem 0.75rem', marginBottom: '0.3rem',
          borderRadius: 8, background: i === 0 ? '#fffbe6' : 'var(--bg)',
          border: '1px solid var(--border)',
        }}>
          <span style={{ fontWeight: 700, width: 28, color: i === 0 ? '#f39c12' : 'var(--muted)' }}>{i + 1}</span>
          <span style={{ flex: 1 }}>{e.nickname}</span>
          <span style={{ fontWeight: 700 }}>{e.score} pts</span>
        </div>
      ))}
    </div>
  );
}

function OpenAnswerReview({ answers, onGrade }) {
  return (
    <div>
      <h3 style={{ marginBottom: '0.75rem' }}>Open-ended answers</h3>
      {answers.length === 0 && <p style={{ color: 'var(--muted)' }}>No answers yet</p>}
      {answers.map(a => (
        <div key={a.id} style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem',
          padding: '0.6rem 0.75rem', marginBottom: '0.3rem',
          borderRadius: 8,
          background: a.is_correct === 1 ? '#eafaf1' : a.is_correct === 0 ? '#fdf2f2' : 'var(--bg)',
          border: '1px solid var(--border)',
        }}>
          <span style={{ width: 110, fontWeight: 600, flexShrink: 0, fontSize: '0.9rem' }}>{a.nickname}</span>
          <span style={{ flex: 1, fontSize: '0.95rem' }}>{a.answer_text}</span>
          <button className="btn-success" style={{ padding: '0.3rem 0.7rem', fontSize: '0.85rem', opacity: a.is_correct === 1 ? 1 : 0.5 }} onClick={() => onGrade(a.id, true)}>✓</button>
          <button className="btn-danger" style={{ padding: '0.3rem 0.7rem', fontSize: '0.85rem', opacity: a.is_correct === 0 ? 1 : 0.5 }} onClick={() => onGrade(a.id, false)}>✗</button>
        </div>
      ))}
    </div>
  );
}

function CountdownBar({ autoAdvanceIn }) {
  const [left, setLeft] = useState(autoAdvanceIn);
  useEffect(() => {
    const t = setInterval(() => setLeft(l => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div style={{ marginBottom: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.25rem' }}>
        <span>Next question in…</span><span>{left}s</span>
      </div>
      <div style={{ background: 'var(--border)', borderRadius: 99, height: 6, overflow: 'hidden' }}>
        <div style={{ height: '100%', background: 'var(--primary)', width: `${(left / autoAdvanceIn) * 100}%`, transition: 'width 1s linear' }} />
      </div>
    </div>
  );
}

function SyncedTimer({ startedAt, timeLimitS }) {
  function calc() { return Math.max(0, timeLimitS - Math.floor((Date.now() - startedAt) / 1000)); }
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    const t = setInterval(() => setLeft(calc()), 500);
    return () => clearInterval(t);
  }, [startedAt, timeLimitS]);
  const pct = (left / timeLimitS) * 100;
  const color = left > 10 ? 'var(--success)' : left > 5 ? 'var(--warning)' : 'var(--danger)';
  return (
    <div style={{ marginBottom: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
        <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Time remaining</span>
        <span style={{ fontWeight: 700, color, fontSize: '1.1rem' }}>{left}s</span>
      </div>
      <div style={{ background: 'var(--border)', borderRadius: 99, height: 8, overflow: 'hidden' }}>
        <div style={{ height: '100%', background: color, width: `${pct}%`, transition: 'width 0.5s linear, background 0.3s' }} />
      </div>
    </div>
  );
}

export default function SessionControl() {
  const { joinCode } = useParams();
  const adminKey = useAdminKey();
  const navigate = useNavigate();

  const [phase, setPhase] = useState('lobby');
  const [participants, setParticipants] = useState([]);
  const [question, setQuestion] = useState(null);
  const [questionMeta, setQuestionMeta] = useState({});
  const [answerCount, setAnswerCount] = useState(0);
  const [openAnswers, setOpenAnswers] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [correctAnswer, setCorrectAnswer] = useState(null);
  const [autoAdvanceIn, setAutoAdvanceIn] = useState(null);
  const [distribution, setDistribution] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!adminKey) return;
    socket.connect();
    socket.emit('admin:join', { joinCode, adminKey });

    socket.on('session:state', ({ status, participants }) => {
      setParticipants(participants);
      if (status === 'finished') setPhase('finished');
    });

    socket.on('session:participant_joined', ({ nickname }) => {
      setParticipants(prev => prev.find(p => p.nickname === nickname) ? prev : [...prev, { nickname, score: 0 }]);
    });

    socket.on('session:question_start', ({ question, questionIndex, totalQuestions, timeLimitS, startedAt }) => {
      setQuestion(question);
      setQuestionMeta({ questionIndex, totalQuestions, timeLimitS, startedAt });
      setAnswerCount(0);
      setOpenAnswers([]);
      setAutoAdvanceIn(null);
      setPhase('question');
    });

    socket.on('session:answer_count', ({ count }) => setAnswerCount(count));

    socket.on('session:open_answers', ({ answers }) => setOpenAnswers(answers));

    socket.on('session:results', ({ leaderboard, correctAnswer, autoAdvanceIn, distribution }) => {
      setLeaderboard(leaderboard);
      setCorrectAnswer(correctAnswer || null);
      setAutoAdvanceIn(autoAdvanceIn || null);
      setDistribution(distribution || []);
      setPhase('review');
    });

    socket.on('session:leaderboard_update', ({ leaderboard }) => setLeaderboard(leaderboard));

    socket.on('session:answer_graded', ({ answerId, isCorrect }) => {
      setOpenAnswers(prev => prev.map(a => a.id === answerId ? { ...a, is_correct: isCorrect ? 1 : 0 } : a));
    });

    socket.on('session:finished', ({ finalLeaderboard }) => {
      setLeaderboard(finalLeaderboard);
      setPhase('finished');
    });

    socket.on('error', ({ message }) => setError(message));

    return () => {
      ['session:state','session:participant_joined','session:question_start','session:answer_count',
       'session:open_answers','session:results','session:leaderboard_update','session:answer_graded',
       'session:finished','error'].forEach(e => socket.off(e));
      socket.disconnect();
    };
  }, [joinCode, adminKey]);

  function startQuiz() { socket.emit('admin:next_question', { joinCode }); }
  function showResultsEarly() { socket.emit('admin:show_results', { joinCode }); }
  function gradeAnswer(answerId, isCorrect) { socket.emit('admin:grade_answer', { joinCode, answerId, isCorrect }); }
  function finishSession() { if (confirm('End the session?')) socket.emit('admin:finish_session', { joinCode }); }

  return (
    <div className="page-wrap" style={{ maxWidth: 760 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <button className="btn-ghost" onClick={() => navigate('/admin/quizzes')} style={{ padding: '0.4rem 0.8rem' }}>← Back</button>
        <h2 style={{ flex: 1, margin: 0, fontSize: '1.1rem' }}>
          Session: <code style={{ background: 'var(--bg)', padding: '0.1rem 0.5rem', borderRadius: 6, letterSpacing: '0.1rem' }}>{joinCode}</code>
        </h2>
        {phase !== 'finished' && (
          <button className="btn-danger" style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem' }} onClick={finishSession}>End</button>
        )}
      </div>

      {error && <p className="error-msg" style={{ marginBottom: '1rem' }}>{error}</p>}

      {/* Join code banner */}
      <div className="card" style={{ textAlign: 'center', marginBottom: '1.5rem', padding: '1.25rem' }}>
        <div style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: '0.25rem' }}>Join at {window.location.origin}</div>
        <div style={{ fontSize: '2.5rem', fontWeight: 800, letterSpacing: '0.3rem', color: 'var(--primary)' }}>{joinCode}</div>
        <div style={{ color: 'var(--muted)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
          {participants.length} participant{participants.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* LOBBY */}
      {phase === 'lobby' && (
        <div>
          <div className="card" style={{ marginBottom: '1rem' }}>
            <h3 style={{ marginBottom: '0.75rem' }}>Participants ({participants.length})</h3>
            {participants.length === 0 && <p style={{ color: 'var(--muted)' }}>Waiting for participants…</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {participants.map(p => <span key={p.nickname} className="badge">{p.nickname}</span>)}
            </div>
          </div>
          <button className="btn-primary" style={{ width: '100%', padding: '0.8rem' }} onClick={startQuiz} disabled={participants.length === 0}>
            Start Quiz →
          </button>
        </div>
      )}

      {/* QUESTION ACTIVE */}
      {phase === 'question' && question && (
        <div>
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <span style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>Q {questionMeta.questionIndex + 1} / {questionMeta.totalQuestions}</span>
              <span className="badge">{question.type === 'multiple_choice' ? 'Multiple Choice' : 'Open-ended'}</span>
            </div>
            <p style={{ fontSize: '1.15rem', fontWeight: 600, margin: '0.5rem 0 0.75rem' }}>{question.prompt}</p>
            {question.image_url && (
              <img src={question.image_url} alt="" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, objectFit: 'contain', marginBottom: '0.75rem', display: 'block' }} />
            )}
            {questionMeta.startedAt && (
              <SyncedTimer startedAt={questionMeta.startedAt} timeLimitS={questionMeta.timeLimitS} />
            )}
            {question.type === 'multiple_choice' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.5rem' }}>
                {question.options.map(o => (
                  <div key={o.label} style={{ padding: '0.6rem 0.9rem', borderRadius: 8, background: OPT_COLORS[o.label], color: '#fff', fontWeight: 600 }}>
                    {o.label}. {o.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <span>Answers received</span>
              <strong>{answerCount} / {participants.length}</strong>
            </div>
            <div style={{ background: 'var(--border)', borderRadius: 99, height: 10, overflow: 'hidden' }}>
              <div style={{ height: '100%', borderRadius: 99, background: 'var(--primary)', width: participants.length ? `${(answerCount / participants.length) * 100}%` : '0%', transition: 'width 0.3s' }} />
            </div>
          </div>

          {question.type === 'open_ended' && openAnswers.length > 0 && (
            <div className="card" style={{ marginBottom: '1rem' }}>
              <OpenAnswerReview answers={openAnswers} onGrade={gradeAnswer} />
            </div>
          )}

          <button className="btn-ghost" style={{ width: '100%' }} onClick={showResultsEarly}>
            Show Results Early
          </button>
        </div>
      )}

      {/* REVIEW */}
      {phase === 'review' && (
        <div>
          {autoAdvanceIn && <CountdownBar key={Date.now()} autoAdvanceIn={autoAdvanceIn} />}
          {question?.type === 'multiple_choice' && correctAnswer && (
            <div className="card" style={{ marginBottom: '1rem', background: '#eafaf1', border: '1px solid var(--success)' }}>
              <strong>Correct:</strong> {correctAnswer.label} — {correctAnswer.text}
            </div>
          )}
          {question?.type === 'multiple_choice' && distribution.length > 0 && (
            <div className="card" style={{ marginBottom: '1rem' }}>
              <h3 style={{ marginBottom: '0.75rem', fontSize: '0.95rem' }}>Answer Distribution</h3>
              {(() => {
                const total = distribution.reduce((s, d) => s + d.count, 0);
                return question.options.map(o => {
                  const d = distribution.find(x => x.label === o.label);
                  const count = d ? d.count : 0;
                  const pct = total ? Math.round((count / total) * 100) : 0;
                  const isCorrect = correctAnswer?.label === o.label;
                  return (
                    <div key={o.label} style={{ marginBottom: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                        <span style={{ width: 22, height: 22, borderRadius: '50%', background: OPT_COLORS[o.label], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 700, flexShrink: 0 }}>{o.label}</span>
                        <span style={{ flex: 1, fontSize: '0.9rem', fontWeight: isCorrect ? 700 : 400 }}>{o.text}</span>
                        <span style={{ fontSize: '0.85rem', color: 'var(--muted)', flexShrink: 0 }}>{count} ({pct}%)</span>
                      </div>
                      <div style={{ background: 'var(--border)', borderRadius: 99, height: 8, overflow: 'hidden' }}>
                        <div style={{ height: '100%', borderRadius: 99, background: isCorrect ? 'var(--success)' : OPT_COLORS[o.label], width: `${pct}%`, transition: 'width 0.5s ease' }} />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
          {question?.type === 'open_ended' && (
            <div className="card" style={{ marginBottom: '1rem' }}>
              <OpenAnswerReview answers={openAnswers} onGrade={gradeAnswer} />
            </div>
          )}
          <div className="card">
            <h3 style={{ marginBottom: '0.75rem' }}>Leaderboard</h3>
            <Leaderboard entries={leaderboard} />
          </div>
        </div>
      )}

      {/* FINISHED */}
      {phase === 'finished' && (
        <div>
          {/* Podium top-3 */}
          {leaderboard.length >= 2 && (() => {
            const top3 = leaderboard.slice(0, 3);
            const podiumOrder = [top3[1], top3[0], top3[2]];
            const podiumHeights = [80, 110, 60];
            const podiumColors = ['#95a5a6', '#f39c12', '#cd7f32'];
            const podiumLabels = ['🥈', '🥇', '🥉'];
            return (
              <div className="card" style={{ marginBottom: '1rem', padding: '1.25rem' }}>
                <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                  <div style={{ fontSize: '1.5rem' }}>🎉</div>
                  <h3 style={{ margin: '0.25rem 0 0' }}>Quiz Finished!</h3>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '0.5rem' }}>
                  {podiumOrder.map((entry, pi) => {
                    if (!entry) return <div key={pi} style={{ flex: 1 }} />;
                    return (
                      <div key={entry.id || entry.nickname} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.2rem', textAlign: 'center' }}>{podiumLabels[pi]}</div>
                        <div style={{ fontWeight: 700, fontSize: '0.8rem', marginBottom: '0.15rem', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{entry.nickname}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: '0.2rem' }}>{entry.score} pts</div>
                        <div style={{ width: '100%', height: podiumHeights[pi], background: podiumColors[pi], borderRadius: '4px 4px 0 0' }} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          <div className="card" style={{ marginBottom: '1rem' }}>
            <h3 style={{ marginBottom: '0.75rem' }}>Final Results</h3>
            <Leaderboard entries={leaderboard} />
          </div>
          <button className="btn-ghost" style={{ width: '100%' }} onClick={() => navigate('/admin/quizzes')}>
            Back to Quizzes
          </button>
        </div>
      )}
    </div>
  );
}
