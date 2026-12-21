import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

interface ErrorEnvelope {
  code: string;
  message: string;
  details: Record<string, unknown>;
  correlationId: string;
}

interface HttpRequestLike {
  headers?: Record<string, string | string[] | undefined>;
}

interface HttpResponseLike {
  setHeader(name: string, value: string): void;
  status(code: number): { json(body: ErrorEnvelope): void };
}

const STATUS_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<HttpRequestLike>();
    const response = http.getResponse<HttpResponseLike>();

    const headerValue = request.headers?.['x-correlation-id'];
    const correlationId =
      typeof headerValue === 'string' && headerValue.trim().length > 0
        ? headerValue.trim()
        : randomUUID();

    response.setHeader('x-correlation-id', correlationId);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const envelope = this.toEnvelope(
        status,
        body,
        exception.message,
        correlationId,
      );
      response.status(status).json(envelope);
      return;
    }

    this.logger.error('Unhandled exception', exception);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      details: {},
      correlationId,
    });
  }

  private toEnvelope(
    status: number,
    body: string | object,
    fallbackMessage: string,
    correlationId: string,
  ): ErrorEnvelope {
    if (typeof body === 'object' && body !== null) {
      const record = body as Record<string, unknown>;
      const code =
        typeof record.code === 'string'
          ? record.code
          : (STATUS_CODES[status] ?? 'HTTP_ERROR');
      const message =
        typeof record.message === 'string' ? record.message : fallbackMessage;
      const details =
        typeof record.details === 'object' && record.details !== null
          ? (record.details as Record<string, unknown>)
          : {};
      return { code, message, details, correlationId };
    }

    return {
      code: STATUS_CODES[status] ?? 'HTTP_ERROR',
      message: typeof body === 'string' ? body : fallbackMessage,
      details: {},
      correlationId,
    };
  }
}
