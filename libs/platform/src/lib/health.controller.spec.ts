import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports live status', () => {
    expect(new HealthController().live()).toEqual({ status: 'ok' });
  });
});
