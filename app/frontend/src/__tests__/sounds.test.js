import { sounds } from '../sounds';

// jsdom doesn't implement Web Audio API — ensure graceful fallback
describe('sounds', () => {
  it('exports all expected sound functions', () => {
    expect(typeof sounds.questionStart).toBe('function');
    expect(typeof sounds.answerSubmit).toBe('function');
    expect(typeof sounds.resultsReveal).toBe('function');
    expect(typeof sounds.tick).toBe('function');
    expect(typeof sounds.fanfare).toBe('function');
  });

  it('calling sounds does not throw even without Web Audio API', () => {
    expect(() => sounds.questionStart()).not.toThrow();
    expect(() => sounds.answerSubmit()).not.toThrow();
    expect(() => sounds.resultsReveal()).not.toThrow();
    expect(() => sounds.tick()).not.toThrow();
    expect(() => sounds.fanfare()).not.toThrow();
  });
});
