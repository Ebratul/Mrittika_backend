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

import { CurrentUser, Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import type { StaffPrincipal } from '../../common/auth/principal.js';
import { idParamSchema } from '../../common/dto/fields.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type {
  ItemCreate,
  ItemDto,
  ItemUpdate,
  MovementCreate,
  MovementDto,
  StatementDto,
  StatementRow,
} from './inventory.interface.js';
import {
  itemCreateSchema,
  itemListQuerySchema,
  itemSchema,
  itemUpdateSchema,
  movementCreateSchema,
  movementListQuerySchema,
  movementSchema,
  statementQuerySchema,
  statementRowSchema,
  statementSchema,
} from './inventory.schemas.js';
import { InventoryService } from './inventory.service.js';

@ApiTags('admin: inventory')
@ApiBearerAuth('staff')
@ApiErrors([401, 'UNAUTHORIZED'])
@Controller('admin/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('items')
  @Permissions(Permission.InventoryRead)
  @ApiOperation({ summary: 'Stock items by category' })
  @ApiOkResponse({ description: 'Items', standardSchema: z.array(itemSchema) })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:read)'])
  items(
    @Query({ schema: itemListQuerySchema }) query: z.infer<typeof itemListQuerySchema>,
  ): Promise<ItemDto[]> {
    return this.inventory.items(query.category, query.includeInactive === 'true');
  }

  @Post('items')
  @Permissions(Permission.InventoryWrite)
  @Audited(AuditAction.InventoryItemCreate, AuditEntity.InventoryItem)
  @ApiOperation({ summary: 'Add a stock item' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: itemSchema })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:write)'], [409, 'CONFLICT: slug taken'])
  create(@Body({ schema: itemCreateSchema }) body: ItemCreate): Promise<ItemDto> {
    return this.inventory.create(body);
  }

  @Get('items/:id')
  @Permissions(Permission.InventoryRead)
  @ApiOperation({ summary: 'One stock item' })
  @ApiOkResponse({ description: 'Item', standardSchema: itemSchema })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:read)'], [404, 'NOT_FOUND'])
  item(@Param('id', { schema: idParamSchema }) id: string): Promise<ItemDto> {
    return this.inventory.item(id);
  }

  @Patch('items/:id')
  @Permissions(Permission.InventoryWrite)
  @Audited(AuditAction.InventoryItemUpdate, AuditEntity.InventoryItem)
  @ApiOperation({
    summary: 'Change a stock item',
    description: 'A new unit cost applies to later movements and the statement value.',
  })
  @ApiOkResponse({ description: 'Updated', standardSchema: itemSchema })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:write)'], [404, 'NOT_FOUND'])
  update(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: itemUpdateSchema }) body: ItemUpdate,
  ): Promise<ItemDto> {
    return this.inventory.update(id, body);
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permissions(Permission.InventoryWrite)
  @Audited(AuditAction.InventoryItemDelete, AuditEntity.InventoryItem)
  @ApiOperation({ summary: 'Remove a stock item (its movements stay)' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:write)'], [404, 'NOT_FOUND'])
  remove(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.inventory.remove(id);
  }

  @Get('movements')
  @Permissions(Permission.InventoryRead)
  @ApiOperation({ summary: 'Movements of one Dhaka day (today by default)' })
  @ApiOkResponse({ description: 'Movements', standardSchema: z.array(movementSchema) })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:read)'])
  movements(
    @Query({ schema: movementListQuerySchema }) query: z.infer<typeof movementListQuerySchema>,
  ): Promise<MovementDto[]> {
    return this.inventory.movements(query.date, query.itemId);
  }

  @Post('movements')
  @Permissions(Permission.StockConsume)
  @Audited(AuditAction.StockMovementAdd, AuditEntity.StockMovement)
  @ApiOperation({
    summary: 'Record opening stock, consumption, waste or an adjustment',
    description:
      "Kitchen staff (stock:consume) record today's consumption and waste only; inventory:write may enter every type for any past day. Adjustments need a reason. Purchases create their own movements.",
  })
  @ApiCreatedResponse({ description: 'Recorded', standardSchema: movementSchema })
  @ApiErrors(
    [403, 'FORBIDDEN (needs stock:consume; other types or days need inventory:write)'],
    [404, 'NOT_FOUND'],
    [422, 'UNPROCESSABLE: future day'],
  )
  addMovement(
    @Body({ schema: movementCreateSchema }) body: MovementCreate,
    @CurrentUser() staff: StaffPrincipal,
  ): Promise<MovementDto> {
    return this.inventory.addMovement(body, staff);
  }

  @Get('statement')
  @Permissions(Permission.InventoryRead)
  @ApiOperation({
    summary: 'Stock statement for a day',
    description:
      'Opening, purchase, total, consumption, waste, adjustment, closing and values at unit cost (business-rules §4.3).',
  })
  @ApiOkResponse({ description: 'Statement', standardSchema: statementSchema })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:read)'])
  statement(
    @Query({ schema: statementQuerySchema }) query: z.infer<typeof statementQuerySchema>,
  ): Promise<StatementDto> {
    return this.inventory.statement(query.date);
  }

  @Get('low-stock')
  @Permissions(Permission.InventoryRead)
  @ApiOperation({ summary: 'Items whose closing stock today is below their reorder level' })
  @ApiOkResponse({ description: 'Items', standardSchema: z.array(statementRowSchema) })
  @ApiErrors([403, 'FORBIDDEN (needs inventory:read)'])
  lowStock(): Promise<StatementRow[]> {
    return this.inventory.lowStock();
  }
}
