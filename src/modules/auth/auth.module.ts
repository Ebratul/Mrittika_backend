import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AccessTokenService } from './access-token.service.js';
import { AuthController } from './auth.controller.js';
import { CustomerAuthController } from './customer-auth.controller.js';
import { CustomerOtpService } from './customer-otp.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { CsrfGuard } from './guards/csrf.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { SessionService } from './session.service.js';
import { SessionCookies } from './session-cookies.js';
import { SmsModule } from './sms/sms.module.js';
import { StaffAuthService } from './staff-auth.service.js';

@Module({
  // Secrets are passed per call from AppConfig, so the module itself carries none.
  imports: [JwtModule.register({}), SmsModule],
  controllers: [AuthController, CustomerAuthController],
  providers: [
    AccessTokenService,
    RefreshTokenService,
    PasswordService,
    LoginAttemptsService,
    SessionCookies,
    SessionService,
    StaffAuthService,
    CustomerOtpService,
    AuthGuard,
    CsrfGuard,
    PermissionsGuard,
  ],
  exports: [
    AccessTokenService,
    PasswordService,
    LoginAttemptsService,
    SessionService,
    RefreshTokenService,
    AuthGuard,
    CsrfGuard,
    PermissionsGuard,
  ],
})
export class AuthModule {}
