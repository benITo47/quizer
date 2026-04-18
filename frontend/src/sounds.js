// Web Audio API sound effects — no external files needed

let ctx = null;

function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

function playTone({ frequency = 440, type = 'sine', duration = 0.15, volume = 0.3, delay = 0 } = {}) {
  try {
    const ac = getCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, ac.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + delay + duration);
    osc.start(ac.currentTime + delay);
    osc.stop(ac.currentTime + delay + duration);
  } catch (_) {}
}

export const sounds = {
  // Played when a participant submits an answer
  answerSubmit() {
    playTone({ frequency: 660, type: 'sine', duration: 0.1, volume: 0.25 });
    playTone({ frequency: 880, type: 'sine', duration: 0.12, volume: 0.2, delay: 0.08 });
  },

  // Played when a new question appears
  questionStart() {
    playTone({ frequency: 523, type: 'triangle', duration: 0.12, volume: 0.3 });
    playTone({ frequency: 659, type: 'triangle', duration: 0.12, volume: 0.3, delay: 0.12 });
    playTone({ frequency: 784, type: 'triangle', duration: 0.18, volume: 0.35, delay: 0.24 });
  },

  // Played when results / leaderboard is shown
  resultsReveal() {
    [0, 0.1, 0.2, 0.3, 0.4].forEach((delay, i) => {
      playTone({ frequency: 330 + i * 110, type: 'sine', duration: 0.18, volume: 0.2, delay });
    });
  },

  // Countdown tick for last 5 seconds
  tick() {
    playTone({ frequency: 880, type: 'square', duration: 0.05, volume: 0.15 });
  },

  // Final fanfare
  fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => playTone({ frequency: f, type: 'triangle', duration: 0.25, volume: 0.3, delay: i * 0.15 }));
  },
};
