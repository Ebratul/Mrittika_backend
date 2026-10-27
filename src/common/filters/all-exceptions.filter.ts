import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { AppConfig } from '../../config/app-config.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import type { ErrorResponse } from '../errors/error-response.js';
import { REQUEST_ID_HEADER, resolveRequestId } from '../middleware/request-id.middleware.js';

type ErrorBody = Omit<ErrorResponse, 'requestId' | 'timestamp'>;

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.REQUEST_TIMEOUT]: ErrorCode.REQUEST_TIMEOUT,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PAYLOAD_TOO_LARGE,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.SERVICE_UNAVAILABLE,
};

function codeForStatus(status: number): ErrorCode {
  return (
    CODE_BY_STATUS[status] ?? (status < 500 ? ErrorCode.BAD_REQUEST : ErrorCode.INTERNAL_ERROR)
  );
}

function httpExceptionMessage(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  if ('message' in response) {
    const { message } = response;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.map(String).join('; ');
  }
  return exception.message;
}

interface ExposedHttpError {
  status: number;
  message: string;
  expose: true;
}

// Errors raised by Express middleware (body-parser) follow the http-errors convention.
function isExposedHttpError(value: unknown): value is ExposedHttpError {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<Record<keyof ExposedHttpError, unknown>>;
  return (
    candidate.expose === true &&
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500 &&
    typeof candidate.message === 'string'
  );
}

export function toErrorBody(exception: unknown, exposeInternalMessage: boolean): ErrorBody {
  if (exception instanceof AppError) {
    return {
      statusCode: exception.getStatus(),
      code: exception.code,
      message: exception.message,
      details: exception.details,
    };
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002') {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'A record with the same unique values already exists',
      };
    }
    if (exception.code === 'P2025') {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Record not found',
      };
    }
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    return {
      statusCode: status,
      code: codeForStatus(status),
      message: httpExceptionMessage(exception),
    };
  }
  if (isExposedHttpError(exception)) {
    return {
      statusCode: exception.status,
      code: codeForStatus(exception.status),
      message: exception.message,
    };
  }
  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: ErrorCode.INTERNAL_ERROR,
    message:
      exposeInternalMessage && exception instanceof Error
        ? exception.message
        : 'Internal server error',
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly config: AppConfig,
    @InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const body = toErrorBody(exception, this.config.isDevelopment);

    if (body.code === ErrorCode.INTERNAL_ERROR) {
      this.logger.error({ err: exception }, 'Unhandled error');
    } else if (!Reflect.has(request, 'log')) {
      // Rejected by Express middleware (e.g. body-parser) before pino-http ran, so no access log exists.
      // pino-http types `req.log` as always present, hence Reflect.has instead of `in`.
      this.logger.warn(
        { method: request.method, url: request.path, statusCode: body.statusCode, code: body.code },
        'Request rejected before routing',
      );
    }

    if (exception instanceof AppError && exception.headers) {
      response.set(exception.headers);
    }
    const payload: ErrorResponse = {
      ...body,
      requestId: resolveRequestId(request.headers[REQUEST_ID_HEADER]),
      timestamp: new Date().toISOString(),
    };
    response.status(body.statusCode).json(payload);
  }
}
