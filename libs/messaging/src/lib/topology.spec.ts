import { EVENTS_EXCHANGE } from './topology';

describe('messaging topology', () => {
  it('uses the approved events exchange name', () => {
    expect(EVENTS_EXCHANGE).toBe('bankflow.events');
  });
});
