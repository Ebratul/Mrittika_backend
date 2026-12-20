import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { StaffController } from './user.controller.js';
import { StaffService } from './user.service.js';

@Module({
  imports: [AuthModule],
  controllers: [StaffController],
  providers: [StaffService],
})
export class UsersModule {}
