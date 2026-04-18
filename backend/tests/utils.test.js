const { generateJoinCode } = require('../src/utils/joinCode');

const VALID_CHARS = /^[A-Z0-9]{6}$/;

describe('generateJoinCode', () => {
  it('returns a 6-character uppercase alphanumeric string', () => {
    const code = generateJoinCode();
    expect(code).toMatch(VALID_CHARS);
  });

  it('generates unique codes across multiple calls', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateJoinCode()));
    // Statistically impossible to collide 50 times in a row
    expect(codes.size).toBeGreaterThan(40);
  });

  it('always returns exactly 6 characters', () => {
    for (let i = 0; i < 20; i++) {
      expect(generateJoinCode()).toHaveLength(6);
    }
  });
});
