import {
  BadRequestException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../errors/app-error.js';
import { ErrorCode } from '../errors/error-code.js';
import { toErrorBody } from './all-exceptions.filter.js';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('prisma failure', {
    code,
    clientVersion: Prisma.prismaVersion.client,
  });
}

describe('toErrorBody', () => {
  it('keeps code and details of an AppError', () => {
    const details = [{ path: 'pageSize', message: 'Invalid input' }];
    const error = new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Request validation failed',
      HttpStatus.BAD_REQUEST,
      details,
    );
    expect(toErrorBody(error, false)).toEqual({
      statusCode: 400,
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Request validation failed',
      details,
    });
  });

  it('maps Prisma P2002 to CONFLICT and P2025 to NOT_FOUND without leaking the driver message', () => {
    expect(toErrorBody(prismaError('P2002'), true)).toEqual({
      statusCode: 409,
      code: ErrorCode.CONFLICT,
      message: 'A record with the same unique values already exists',
    });
    expect(toErrorBody(prismaError('P2025'), true)).toEqual({
      statusCode: 404,
      code: ErrorCode.NOT_FOUND,
      message: 'Record not found',
    });
  });

  it('treats other Prisma errors as internal', () => {
    expect(toErrorBody(prismaError('P1001'), false)).toMatchObject({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal server error',
    });
  });

  it('passes HttpException status through and derives the code', () => {
    expect(toErrorBody(new NotFoundException('Cannot GET /api/v1/nope'), false)).toEqual({
      statusCode: 404,
      code: ErrorCode.NOT_FOUND,
      message: 'Cannot GET /api/v1/nope',
    });
    expect(toErrorBody(new BadRequestException(['a is required', 'b is required']), false)).toEqual(
      {
        statusCode: 400,
        code: ErrorCode.BAD_REQUEST,
        message: 'a is required; b is required',
      },
    );
    expect(toErrorBody(new ServiceUnavailableException(), false)).toMatchObject({
      statusCode: 503,
      code: ErrorCode.SERVICE_UNAVAILABLE,
    });
  });

  it('maps exposed http-errors from Express middleware', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
    });
    expect(toErrorBody(tooLarge, false)).toEqual({
      statusCode: 413,
      code: ErrorCode.PAYLOAD_TOO_LARGE,
      message: 'request entity too large',
    });
  });

  it('hides the message of unknown errors unless asked to expose it', () => {
    const error = new Error('connection string postgres://secret@db');
    expect(toErrorBody(error, false)).toEqual({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal server error',
    });
    expect(toErrorBody(error, true).message).toBe('connection string postgres://secret@db');
    expect(toErrorBody('thrown string', true).message).toBe('Internal server error');
  });
});
