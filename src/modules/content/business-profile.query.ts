import type { BusinessProfile } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * findFirst, not findUnique: Prisma batches findUnique calls made in the same tick into one
 * `singleton IN (...)` query, and Boolean fields do not accept `in`, so concurrent reads failed with a 500.
 */
export function findBusinessProfile(prisma: PrismaService): Promise<BusinessProfile | null> {
  return prisma.businessProfile.findFirst({ where: { singleton: true } });
}
