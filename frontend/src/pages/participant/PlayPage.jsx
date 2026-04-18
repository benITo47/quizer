import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import socket from '../../socket';
import { sounds } from '../../sounds';

const OPT_COLORS = { A: '#e74c3c', B: '#3498db', C: '#f39c12', D: '#27ae60' };

function WaitingRoom({ joinCode, nickname }) {
  return (
    <div className="page-center" style={{ flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ textAlign: 'center', maxWidth: 420, width: '100%' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>⏳</div>
        <h2 style={{ marginBottom: '0.5rem' }}>Waiting for the host…</h2>
        <p style={{ color: 'var(--muted)' }}>
          Joined as <strong>{nickname}</strong>
        </p>
        <div style={{
          marginTop: '1.5rem', padding: '0.75rem', borderRadius: 8,
          background: 'var(--bg)', border: '1px solid var(--border)',
        }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '0.2rem' }}>Session code</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, letterSpacing: '0.3rem', color: 'var(--primary)' }}>
            {joinCode}
          </div>
        </div>
      </div>
    </div>
  );
}

function QuestionView({ question, questionIndex, totalQuestions, timeLimitS, startedAt, participantId, onAnswered }) {
  const [submitted, setSubmitted] = useState(false);
  const [openText, setOpenText] = useState('');
  const [selected, setSelected] = useState(null);
  const timerRef = useRef(null);

  // Compute remaining time from server timestamp (synced clock)
  function calcTimeLeft() {
    const elapsed = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
    return Math.max(0, timeLimitS - elapsed);
  }

  const [timeLeft, setTimeLeft] = useState(calcTimeLeft);

  useEffect(() => {
    setSubmitted(false);
    setOpenText('');
    setSelected(null);
    setTimeLeft(calcTimeLeft());
    sounds.questionStart();
  }, [question.id]);

  useEffect(() => {
    if (submitted) return;
    timerRef.current = setInterval(() => {
      const remaining = calcTimeLeft();
      if (remaining <= 5 && remaining > 0) sounds.tick();
      setTimeLeft(remaining);
      if (remaining <= 0) clearInterval(timerRef.current);
    }, 500);
    return () => clearInterval(timerRef.current);
  }, [question.id, submitted]);

  function submitAnswer(answerText) {
    if (submitted) return;
    setSubmitted(true);
    clearInterval(timerRef.current);
    sounds.answerSubmit();
    socket.emit('participant:answer', { participantId, questionId: question.id, answerText });
    onAnswered();
  }

  const timerPct = (timeLeft / timeLimitS) * 100;
  const timerColor = timeLeft > 10 ? 'var(--success)' : timeLeft > 5 ? 'var(--warning)' : 'var(--danger)';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{
        background: 'var(--primary)', color: '#fff',
        padding: '0.75rem 1rem',
        display: 'flex', alignItems: 'center', gap: '0.75rem',
      }}>
        <span style={{ fontSize: '0.85rem', opacity: 0.85 }}>Q {questionIndex + 1}/{totalQuestions}</span>
        <div style={{ flex: 1 }} />
        <div style={{
          fontSize: '1.3rem', fontWeight: 800,
          color: timeLeft <= 5 ? '#ffcccc' : '#fff',
        }}>
          {timeLeft}s
        </div>
      </div>
      {/* Timer bar */}
      <div style={{ height: 6, background: 'rgba(0,0,0,0.15)', flexShrink: 0 }}>
        <div style={{
          height: '100%', background: timerColor,
          width: `${timerPct}%`, transition: 'width 1s linear, background 0.3s',
        }} />
      </div>

      {/* Question */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '1rem' }}>
        <div className="card" style={{ textAlign: 'center', marginBottom: '1rem' }}>
          <p style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0, lineHeight: 1.4 }}>
            {question.prompt}
          </p>
          {question.image_url && (
            <img src={question.image_url} alt="" style={{ marginTop: '0.75rem', maxWidth: '100%', maxHeight: 200, objectFit: 'contain', borderRadius: 8, display: 'block', margin: '0.75rem auto 0' }} />
          )}
        </div>

        {submitted ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: '2rem', flex: 1 }}>
            <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>✅</div>
            <div style={{ fontWeight: 600 }}>Answer submitted!</div>
            <div style={{ fontSize: '0.9rem', marginTop: '0.25rem' }}>Waiting for results…</div>
          </div>
        ) : question.type === 'multiple_choice' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', flex: 1 }}>
            {question.options.map(o => (
              <button
                key={o.label}
                onClick={() => submitAnswer(o.label)}
                style={{
                  background: OPT_COLORS[o.label],
                  color: '#fff', border: 'none',
                  borderRadius: 12, padding: '1rem 0.75rem',
                  fontSize: '1rem', fontWeight: 600,
                  cursor: 'pointer', lineHeight: 1.3,
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  transition: 'transform 0.1s',
                  minHeight: 70,
                }}
                onMouseDown={e => e.currentTarget.style.transform = 'scale(0.96)'}
                onMouseUp={e => e.currentTarget.style.transform = 'scale(1)'}
                onTouchStart={e => e.currentTarget.style.transform = 'scale(0.96)'}
                onTouchEnd={e => e.currentTarget.style.transform = 'scale(1)'}
              >
                <span style={{
                  background: 'rgba(0,0,0,0.2)', borderRadius: '50%',
                  width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0, fontSize: '0.85rem',
                }}>{o.label}</span>
                <span style={{ flex: 1 }}>{o.text}</span>
              </button>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
            <textarea
              rows={4}
              value={openText}
              onChange={e => setOpenText(e.target.value)}
              placeholder="Type your answer…"
              style={{ resize: 'none', flex: 1, minHeight: 100, fontSize: '1rem' }}
              autoFocus
            />
            <button
              className="btn-primary"
              style={{ padding: '0.9rem', fontSize: '1.05rem', fontWeight: 700 }}
              onClick={() => submitAnswer(openText.trim())}
              disabled={!openText.trim() || timeLeft === 0}
            >
              Submit Answer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LeaderboardView({ leaderboard, participantId, correctAnswer, questionType, distribution, questionOptions }) {
  useEffect(() => {
    sounds.resultsReveal();
  }, []);

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', padding: '1rem',
    }}>
      <div style={{ width: '100%', maxWidth: 500 }}>
        {correctAnswer && questionType === 'multiple_choice' && (
          <div className="card" style={{
            marginBottom: '0.75rem', background: '#eafaf1',
            border: '1px solid var(--success)', textAlign: 'center',
          }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.15rem' }}>Correct answer</div>
            <strong style={{ fontSize: '1.1rem' }}>{correctAnswer.label} — {correctAnswer.text}</strong>
          </div>
        )}

        {questionType === 'multiple_choice' && distribution && distribution.length > 0 && questionOptions && (
          <div className="card" style={{ marginBottom: '0.75rem' }}>
            {(() => {
              const total = distribution.reduce((s, d) => s + d.count, 0);
              return questionOptions.map(o => {
                const d = distribution.find(x => x.label === o.label);
                const count = d ? d.count : 0;
                const pct = total ? Math.round((count / total) * 100) : 0;
                const isCorrect = correctAnswer?.label === o.label;
                const colors = { A: '#e74c3c', B: '#3498db', C: '#f39c12', D: '#27ae60' };
                return (
                  <div key={o.label} style={{ marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.2rem' }}>
                      <span style={{ width: 20, height: 20, borderRadius: '50%', background: colors[o.label], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 700, flexShrink: 0 }}>{o.label}</span>
                      <span style={{ flex: 1, fontSize: '0.85rem', fontWeight: isCorrect ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.text}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--muted)', flexShrink: 0 }}>{pct}%</span>
                    </div>
                    <div style={{ background: 'var(--border)', borderRadius: 99, height: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', borderRadius: 99, background: isCorrect ? 'var(--success)' : colors[o.label], width: `${pct}%`, transition: 'width 0.5s ease' }} />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        <div className="card">
          <h2 style={{ textAlign: 'center', marginBottom: '1rem', fontSize: '1.3rem' }}>Leaderboard</h2>
          {leaderboard.map((e, i) => {
            const isMe = e.id === participantId;
            return (
              <div key={e.id || e.nickname} style={{
                display: 'flex', alignItems: 'center', gap: '0.6rem',
                padding: '0.55rem 0.75rem', marginBottom: '0.3rem',
                borderRadius: 8,
                background: isMe ? '#f0f0ff' : i === 0 ? '#fffbe6' : 'var(--bg)',
                border: isMe ? '2px solid var(--primary)' : '1px solid var(--border)',
              }}>
                <span style={{ fontWeight: 700, width: 26, fontSize: '0.9rem', color: i === 0 ? '#f39c12' : 'var(--muted)' }}>
                  {i + 1}
                </span>
                <span style={{ flex: 1, fontWeight: isMe ? 700 : 400, fontSize: '0.95rem' }}>
                  {e.nickname}{isMe ? ' 👤' : ''}
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{e.score} pts</span>
              </div>
            );
          })}
        </div>
        <p style={{ textAlign: 'center', color: 'var(--muted)', marginTop: '0.75rem', fontSize: '0.9rem' }}>
          Waiting for next question…
        </p>
      </div>
    </div>
  );
}

function FinalScreen({ leaderboard, participantId }) {
  const myRank = leaderboard.findIndex(e => e.id === participantId) + 1;
  const [show, setShow] = useState(false);

  useEffect(() => {
    sounds.fanfare();
    const t = setTimeout(() => setShow(true), 300);
    return () => clearTimeout(t);
  }, []);

  const top3 = leaderboard.slice(0, 3);
  // Podium order: 2nd (left), 1st (center, tallest), 3rd (right)
  const podiumOrder = [top3[1], top3[0], top3[2]];
  const podiumHeights = [120, 160, 90];
  const podiumColors = ['#95a5a6', '#f39c12', '#cd7f32'];
  const podiumLabels = ['🥈', '🥇', '🥉'];

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', padding: '1rem',
      background: 'linear-gradient(160deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
    }}>
      <div style={{ width: '100%', maxWidth: 500 }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem', color: '#fff' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.25rem' }}>🏆</div>
          <h2 style={{ color: '#fff', margin: '0 0 0.25rem', fontSize: '1.6rem' }}>Quiz Over!</h2>
          {myRank > 0 && (
            <p style={{ color: 'rgba(255,255,255,0.7)', margin: 0 }}>
              You finished #{myRank}
              {myRank === 1 ? ' 🥇' : myRank === 2 ? ' 🥈' : myRank === 3 ? ' 🥉' : ''}
            </p>
          )}
        </div>

        {/* Podium */}
        {top3.length >= 2 && (
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
            {podiumOrder.map((entry, pi) => {
              if (!entry) return <div key={pi} style={{ flex: 1 }} />;
              const isMe = entry.id === participantId;
              const height = podiumHeights[pi];
              return (
                <div key={entry.id || entry.nickname} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    fontSize: '0.9rem', fontWeight: 700, color: '#fff',
                    marginBottom: '0.3rem', textAlign: 'center',
                    opacity: show ? 1 : 0, transform: show ? 'translateY(0)' : 'translateY(-20px)',
                    transition: 'all 0.5s ease',
                  }}>
                    {podiumLabels[pi]}
                  </div>
                  <div style={{
                    fontWeight: 700, color: '#fff', fontSize: '0.85rem',
                    marginBottom: '0.25rem', textAlign: 'center',
                    maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    opacity: show ? 1 : 0, transition: 'opacity 0.5s ease 0.1s',
                    textShadow: isMe ? '0 0 8px rgba(255,255,255,0.8)' : 'none',
                  }}>
                    {entry.nickname}{isMe ? ' 👤' : ''}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.7)', marginBottom: '0.3rem', opacity: show ? 1 : 0, transition: 'opacity 0.5s ease 0.15s' }}>
                    {entry.score} pts
                  </div>
                  <div style={{
                    width: '100%', height,
                    background: podiumColors[pi],
                    borderRadius: '6px 6px 0 0',
                    display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
                    paddingTop: '0.5rem',
                    transform: show ? 'scaleY(1)' : 'scaleY(0)',
                    transformOrigin: 'bottom',
                    transition: `transform 0.6s ease ${pi * 0.1}s`,
                    boxShadow: isMe ? `0 0 20px ${podiumColors[pi]}` : 'none',
                  }} />
                </div>
              );
            })}
          </div>
        )}

        {/* Full results list */}
        <div className="card" style={{ background: 'rgba(255,255,255,0.95)' }}>
          <h3 style={{ textAlign: 'center', marginBottom: '0.75rem' }}>Final Results</h3>
          {leaderboard.map((e, i) => {
            const isMe = e.id === participantId;
            const medal = ['🥇', '🥈', '🥉'][i] || '';
            return (
              <div key={e.id || e.nickname} style={{
                display: 'flex', alignItems: 'center', gap: '0.6rem',
                padding: '0.5rem 0.6rem', marginBottom: '0.3rem',
                borderRadius: 8,
                background: isMe ? '#f0f0ff' : i === 0 ? '#fffbe6' : 'var(--bg)',
                border: isMe ? '2px solid var(--primary)' : '1px solid var(--border)',
              }}>
                <span style={{ width: 26, fontSize: '0.9rem', fontWeight: 700, color: 'var(--muted)' }}>{medal || i + 1}</span>
                <span style={{ flex: 1, fontWeight: isMe ? 700 : 400 }}>
                  {e.nickname}{isMe ? ' 👤' : ''}
                </span>
                <span style={{ fontWeight: 700 }}>{e.score} pts</span>
              </div>
            );
          })}
        </div>
        <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
          <a href="/" style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem' }}>Play another quiz →</a>
        </div>
      </div>
    </div>
  );
}

export default function PlayPage() {
  const { joinCode } = useParams();
  const navigate = useNavigate();

  const stored = JSON.parse(sessionStorage.getItem(`participant_${joinCode}`) || 'null');

  const [phase, setPhase] = useState('waiting');
  const [question, setQuestion] = useState(null);
  const [questionMeta, setQuestionMeta] = useState({});
  const [leaderboard, setLeaderboard] = useState([]);
  const [correctAnswer, setCorrectAnswer] = useState(null);
  const [distribution, setDistribution] = useState([]);

  useEffect(() => {
    if (!stored) {
      navigate(`/join/${joinCode}`);
      return;
    }

    socket.connect();
    socket.emit('participant:join', {
      joinCode,
      nickname: stored.nickname,
      participantId: stored.participantId,
    });

    socket.on('session:question_start', ({ question, questionIndex, totalQuestions, timeLimitS, startedAt }) => {
      setQuestion(question);
      setQuestionMeta({ questionIndex, totalQuestions, timeLimitS, startedAt });
      setPhase('question');
    });

    socket.on('session:results', ({ leaderboard, correctAnswer, distribution }) => {
      setLeaderboard(leaderboard);
      setCorrectAnswer(correctAnswer || null);
      setDistribution(distribution || []);
      setPhase('review');
    });

    socket.on('session:leaderboard_update', ({ leaderboard }) => {
      setLeaderboard(leaderboard);
    });

    socket.on('session:finished', ({ finalLeaderboard }) => {
      setLeaderboard(finalLeaderboard);
      setPhase('finished');
    });

    return () => {
      socket.off('session:question_start');
      socket.off('session:results');
      socket.off('session:leaderboard_update');
      socket.off('session:finished');
      socket.disconnect();
    };
  }, [joinCode]);

  if (!stored) return null;

  if (phase === 'waiting') return <WaitingRoom joinCode={joinCode} nickname={stored.nickname} />;

  if (phase === 'question' && question) {
    return (
      <QuestionView
        key={question.id}
        question={question}
        questionIndex={questionMeta.questionIndex}
        totalQuestions={questionMeta.totalQuestions}
        timeLimitS={questionMeta.timeLimitS}
        startedAt={questionMeta.startedAt}
        participantId={stored.participantId}
        onAnswered={() => {}}
      />
    );
  }

  if (phase === 'review') {
    return (
      <LeaderboardView
        leaderboard={leaderboard}
        participantId={stored.participantId}
        correctAnswer={correctAnswer}
        questionType={question?.type}
        distribution={distribution}
        questionOptions={question?.options}
      />
    );
  }

  if (phase === 'finished') {
    return <FinalScreen leaderboard={leaderboard} participantId={stored.participantId} />;
  }

  return null;
}
