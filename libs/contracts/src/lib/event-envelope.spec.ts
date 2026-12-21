import { EventEnvelope } from './event-envelope';

describe('EventEnvelope', () => {
  it('carries a typed payload and envelope metadata', () => {
    const event: EventEnvelope<{ accountId: string }> = {
      eventId: '7b0e4c1a-8f47-4f8e-9f56-6a5ce1a2e9b1',
      eventType: 'accounts.account.opened',
      version: 1,
      producer: 'accounts-service',
      aggregateType: 'account',
      aggregateId: '9d0c2f6e-2c4d-4e7f-a9b8-5a1f2c3d4e5f',
      aggregateVersion: 1,
      occurredAt: '2026-12-21T10:00:00.000Z',
      correlationId: '4f3c2b1a-0e9d-4c8b-8a7f-6e5d4c3b2a19',
      causationId: null,
      payload: { accountId: '9d0c2f6e-2c4d-4e7f-a9b8-5a1f2c3d4e5f' },
    };

    expect(event.eventId).toBeDefined();
    expect(event.payload.accountId).toBe(event.aggregateId);
  });
});
