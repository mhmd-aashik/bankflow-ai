import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './app.module';

describe('Accounts service', () => {
  let app: INestApplication;
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL ??=
      'postgres://bankflow:bankflow@localhost:5433/bankflow_accounts';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it('GET /health/live returns ok', async () => {
    await request(app.getHttpServer())
      .get('/health/live')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('POST /accounts validates the request body', async () => {
    const response = await request(app.getHttpServer())
      .post('/accounts')
      .send({ ownerRef: '', type: 'BROKERAGE', currency: 'usd' })
      .expect(400);

    expect(response.body).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
    });
    expect(response.body.details.issues).toHaveLength(3);
    expect(response.body.correlationId).toEqual(expect.any(String));
    expect(response.headers['x-correlation-id']).toBe(
      response.body.correlationId,
    );
  });
});
