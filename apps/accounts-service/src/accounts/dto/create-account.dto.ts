import { z } from 'zod';

export const createAccountSchema = z
  .object({
    ownerRef: z.string().trim().min(1).max(255),
    type: z.enum(['CHECKING', 'SAVINGS']),
    currency: z
      .string()
      .trim()
      .regex(
        /^[A-Z]{3}$/,
        'currency must be a 3-letter uppercase ISO 4217 code',
      ),
  })
  .strict();

export type CreateAccountDto = z.infer<typeof createAccountSchema>;
