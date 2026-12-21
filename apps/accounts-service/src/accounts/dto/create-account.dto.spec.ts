import { createAccountSchema } from './create-account.dto';

describe('createAccountSchema', () => {
  it('accepts a valid account creation request', () => {
    expect(
      createAccountSchema.parse({
        ownerRef: ' customer-123 ',
        type: 'CHECKING',
        currency: 'USD',
      }),
    ).toEqual({
      ownerRef: 'customer-123',
      type: 'CHECKING',
      currency: 'USD',
    });
  });

  it('rejects missing fields, unknown fields, and invalid values', () => {
    expect(
      createAccountSchema.safeParse({
        ownerRef: '',
        type: 'BROKERAGE',
        currency: 'usd',
        extra: true,
      }).success,
    ).toBe(false);
  });
});
