// `pnpm auth:unlock <email>`: clears every sign-in counter and lock of one staff account, for when nobody
// who could reset the password can sign in. In the image: `node dist/scripts/unlock-login.js <email>`.
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';

import { ClockModule } from '../src/common/time/clock.module.js';
import { ConfigModule } from '../src/config/config.module.js';
import { LoginAttemptsService } from '../src/modules/auth/login-attempts.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RedisModule } from '../src/redis/redis.module.js';

// Only what the counters need; the full AppModule would also start the SMS provider and HTTP wiring.
@Module({
  imports: [
    ConfigModule,
    ClockModule,
    LoggerModule.forRoot({ pinoHttp: { level: 'warn' } }),
    PrismaModule,
    RedisModule,
  ],
  providers: [LoginAttemptsService],
})
class UnlockModule {}

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: pnpm auth:unlock <email>');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(UnlockModule, { logger: false });
try {
  const user = await app
    .get(PrismaService)
    .user.findUnique({ where: { email }, select: { id: true } });
  await app.get(LoginAttemptsService).clear(email, user?.id ?? null);
  console.log(`auth:unlock: sign-in counters cleared${user ? '' : ' (no account has this email)'}`);
} finally {
  await app.close();
}
