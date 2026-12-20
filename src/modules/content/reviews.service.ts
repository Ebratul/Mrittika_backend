import { HttpStatus, Injectable } from '@nestjs/common';

import { clientNetwork } from '../../common/auth/login-backoff.js';
import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { hmacSha256Hex } from '../../common/crypto/crypto.js';
import { Paginated } from '../../common/dto/paginated.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import type { Prisma, Review } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RateWindowService } from '../../redis/rate-window.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type { AdminReviewDto, ReviewDto, ReviewPage, ReviewSubmit } from './content.interface.js';
import { plainText } from './sanitize.js';

const REVIEWS_PER_NETWORK_PER_HOUR = 5;
const HOUR_MS = 60 * 60_000;

function toReview(row: Review): ReviewDto {
  return {
    id: row.id,
    name: row.name,
    rating: row.rating,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAdmin(row: Review): AdminReviewDto {
  return {
    ...toReview(row),
    phone: row.phone,
    isApproved: row.isApproved,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    orderId: row.orderId,
  };
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly windows: RateWindowService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
  ) {}

  async approved(page: number, pageSize: number): Promise<ReviewPage> {
    const where: Prisma.ReviewWhereInput = { isApproved: true };
    const [rows, total, groups] = await Promise.all([
      this.prisma.db.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.db.review.count({ where }),
      this.prisma.db.review.groupBy({ by: ['rating'], where, _count: { _all: true } }),
    ]);
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    for (const group of groups) {
      distribution[group.rating as 1 | 2 | 3 | 4 | 5] = group._count._all;
      sum += group.rating * group._count._all;
    }
    const paginated = new Paginated(rows.map(toReview), total, page, pageSize).toResponse();
    return {
      ...paginated,
      summary: { average: total > 0 ? (sum / total).toFixed(1) : null, count: total, distribution },
    };
  }

  /**
   * Stores a review for moderation. A filled honeypot gets the same answer and nothing is stored, so bots
   * learn nothing; real visitors are limited per network.
   */
  async submit(body: ReviewSubmit, ip: string | null): Promise<void> {
    if (body.website?.trim()) return;
    // Per /24 or /64, so rotating addresses inside one IPv6 allocation does not lift the limit.
    const ipHash = hmacSha256Hex(this.config.get('OTP_PEPPER'), `review:${clientNetwork(ip)}`);
    const hit = await this.windows.tryHit(
      `review:ip:${ipHash}`,
      HOUR_MS,
      REVIEWS_PER_NETWORK_PER_HOUR,
    );
    if (!hit.allowed) {
      const seconds = String(Math.max(1, Math.ceil(hit.waitMs / 1000)));
      throw new AppError(
        ErrorCode.TOO_MANY_REQUESTS,
        'Too many reviews from this network; try again later',
        HttpStatus.TOO_MANY_REQUESTS,
        undefined,
        {
          'Retry-After': seconds,
        },
      );
    }
    const name = plainText(body.name);
    const text = plainText(body.text);
    if (name.length < 2 || text.length < 10) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'Review text is too short',
        HttpStatus.BAD_REQUEST,
        [{ path: text.length < 10 ? 'text' : 'name', message: 'too short once markup is removed' }],
      );
    }
    await this.prisma.review.create({
      data: { name, text, rating: body.rating, phone: body.phone ?? null },
    });
  }

  async list(
    status: 'pending' | 'approved' | 'all',
    page: number,
    pageSize: number,
  ): Promise<Paginated<AdminReviewDto>> {
    const where: Prisma.ReviewWhereInput =
      status === 'all' ? {} : { isApproved: status === 'approved' };
    const [rows, total] = await Promise.all([
      this.prisma.db.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.db.review.count({ where }),
    ]);
    return new Paginated(rows.map(toAdmin), total, page, pageSize);
  }

  private async load(id: string): Promise<Review> {
    const row = await this.prisma.db.review.findUnique({ where: { id } });
    if (!row) throw new AppError(ErrorCode.NOT_FOUND, 'Review not found', HttpStatus.NOT_FOUND);
    return row;
  }

  async moderate(id: string, approve: boolean, actorId: string): Promise<AdminReviewDto> {
    this.audit.setBefore(toAdmin(await this.load(id)));
    const row = await this.prisma.review.update({
      where: { id },
      data: approve
        ? { isApproved: true, approvedById: actorId, approvedAt: this.clock.now() }
        : { isApproved: false, approvedById: null, approvedAt: null },
    });
    await this.cache.bump(CacheTag.Content);
    return toAdmin(row);
  }

  async remove(id: string): Promise<void> {
    this.audit.setBefore(toAdmin(await this.load(id)));
    await this.prisma.review.update({
      where: { id },
      data: { deletedAt: this.clock.now(), isApproved: false },
    });
    await this.cache.bump(CacheTag.Content);
  }
}
