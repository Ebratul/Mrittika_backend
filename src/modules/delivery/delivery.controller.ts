import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { CacheTag } from '../../common/cache/cache-tags.js';
import { PublicCache } from '../../common/cache/public-cache.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { idParamSchema } from '../../common/dto/fields.js';
import { type ReorderBody, reorderSchema } from '../../common/reorder.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery } from '../catalog/catalog.interface.js';
import { localeQuerySchema } from '../catalog/catalog.schemas.js';
import type {
  RiderCreate,
  RiderDto,
  RiderUpdate,
  ZoneCreate,
  ZoneDto,
  ZoneUpdate,
} from './delivery.interface.js';
import {
  riderCreateSchema,
  riderSchema,
  riderUpdateSchema,
  zoneCreateSchema,
  zoneSchema,
  zoneUpdateSchema,
} from './delivery.schemas.js';
import { DeliveryService } from './delivery.service.js';

@ApiTags('delivery')
@Public()
@Controller('delivery-zones')
export class DeliveryPublicController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  @PublicCache(CacheTag.Settings)
  @ApiOperation({ summary: 'Areas we deliver to, with the suggested delivery charge' })
  @ApiOkResponse({ description: 'Zones', standardSchema: z.array(zoneSchema) })
  zones(@Query({ schema: localeQuerySchema }) query: LocaleQuery): Promise<ZoneDto[]> {
    return this.delivery.zones(query.locale);
  }
}

@ApiTags('admin: delivery')
@ApiBearerAuth('staff')
@Permissions(Permission.ZonesWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs zones:write)'])
@Controller('admin/delivery-zones')
export class ZonesAdminController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  @ApiOperation({ summary: 'All zones, including inactive ones' })
  @ApiOkResponse({ description: 'Zones', standardSchema: z.array(zoneSchema) })
  zones(): Promise<ZoneDto[]> {
    return this.delivery.zones('bn', true);
  }

  @Post()
  @Audited(AuditAction.ZoneCreate, AuditEntity.DeliveryZone)
  @ApiOperation({ summary: 'Add a delivery zone' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: zoneSchema })
  @ApiErrors([409, 'CONFLICT: slug taken'])
  createZone(@Body({ schema: zoneCreateSchema }) body: ZoneCreate): Promise<ZoneDto> {
    return this.delivery.createZone(body);
  }

  @Patch('reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ZoneReorder, AuditEntity.DeliveryZone)
  @ApiOperation({ summary: 'Reorder zones' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderZones(@Body({ schema: reorderSchema }) body: ReorderBody): Promise<void> {
    return this.delivery.reorderZones(body.ids);
  }

  @Patch(':id')
  @Audited(AuditAction.ZoneUpdate, AuditEntity.DeliveryZone)
  @ApiOperation({ summary: 'Update a zone' })
  @ApiOkResponse({ description: 'Updated', standardSchema: zoneSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'])
  updateZone(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: zoneUpdateSchema }) body: ZoneUpdate,
  ): Promise<ZoneDto> {
    return this.delivery.updateZone(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.ZoneDelete, AuditEntity.DeliveryZone)
  @ApiOperation({ summary: 'Remove a zone' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeZone(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.delivery.removeZone(id);
  }
}

@ApiTags('admin: delivery')
@ApiBearerAuth('staff')
@Permissions(Permission.RidersWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs riders:write)'])
@Controller('admin/riders')
export class RidersAdminController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  @ApiOperation({ summary: 'Riders' })
  @ApiOkResponse({ description: 'Riders', standardSchema: z.array(riderSchema) })
  riders(): Promise<RiderDto[]> {
    return this.delivery.riders();
  }

  @Post()
  @Audited(AuditAction.RiderCreate, AuditEntity.Rider)
  @ApiOperation({ summary: 'Add a rider' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: riderSchema })
  @ApiErrors([409, 'CONFLICT: phone taken'])
  createRider(@Body({ schema: riderCreateSchema }) body: RiderCreate): Promise<RiderDto> {
    return this.delivery.createRider(body);
  }

  @Patch(':id')
  @Audited(AuditAction.RiderUpdate, AuditEntity.Rider)
  @ApiOperation({ summary: 'Update a rider' })
  @ApiOkResponse({ description: 'Updated', standardSchema: riderSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'])
  updateRider(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: riderUpdateSchema }) body: RiderUpdate,
  ): Promise<RiderDto> {
    return this.delivery.updateRider(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.RiderDelete, AuditEntity.Rider)
  @ApiOperation({ summary: 'Remove a rider' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT: a staff account is linked'])
  removeRider(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.delivery.removeRider(id);
  }
}
