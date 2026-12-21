import { generateAccountNumber } from './account-number.generator';

describe('generateAccountNumber', () => {
  it('returns a BF-prefixed 12-digit number', () => {
    expect(generateAccountNumber()).toMatch(/^BF\d{12}$/);
  });

  it('generates different numbers across calls', () => {
    const numbers = new Set(
      Array.from({ length: 50 }, () => generateAccountNumber()),
    );
    expect(numbers.size).toBe(50);
  });
});
