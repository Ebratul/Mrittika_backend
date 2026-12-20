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
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { Permissions } from '../../common/auth/decorators.js';
import { Permission } from '../../common/auth/permissions.js';
import { CacheTag } from '../../common/cache/cache-tags.js';
import { PublicCache } from '../../common/cache/public-cache.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { idParamSchema, slugParamSchema } from '../../common/dto/fields.js';
import { type ReorderBody, reorderSchema } from '../../common/reorder.js';
import { AuditAction, AuditEntity } from '../audit/audit-actions.js';
import { Audited } from '../audit/audited.decorator.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery } from '../catalog/catalog.interface.js';
import { localeQuerySchema } from '../catalog/catalog.schemas.js';
import type {
  ProgramMenuDto,
  ProgramMenuUpdate,
  ProgramMenuWrite,
  SetMenuDto,
  SetMenuUpdate,
  SetMenuWrite,
} from './menu.interface.js';
import {
  programMenuSchema,
  programMenuUpdateSchema,
  programMenuWriteSchema,
  setMenuSchema,
  setMenuUpdateSchema,
  setMenuWriteSchema,
} from './menu.schemas.js';
import { MenusService } from './menu.service.js';

@ApiTags('menus')
@Public()
@Controller()
export class MenusPublicController {
  constructor(private readonly menus: MenusService) {}

  @Get('program-menus')
  @PublicCache(CacheTag.Menus)
  @ApiOperation({ summary: 'Program menu tiers with items, per-head price and minimum guests' })
  @ApiOkResponse({ description: 'Tiers, BASIC first', standardSchema: z.array(programMenuSchema) })
  programMenus(
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<ProgramMenuDto[]> {
    return this.menus.programMenus(query.locale);
  }

  @Get('set-menus')
  @PublicCache(CacheTag.Menus)
  @ApiOperation({ summary: 'Set menus with items, per-person price and minimum quantity' })
  @ApiOkResponse({ description: 'Set menus', standardSchema: z.array(setMenuSchema) })
  setMenus(@Query({ schema: localeQuerySchema }) query: LocaleQuery): Promise<SetMenuDto[]> {
    return this.menus.setMenus(query.locale);
  }

  @Get('set-menus/:slug')
  @PublicCache(CacheTag.Menus)
  @ApiOperation({ summary: 'One set menu' })
  @ApiParam({ name: 'slug', example: 'set-menu-1' })
  @ApiOkResponse({ description: 'Set menu', standardSchema: setMenuSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  setMenu(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<SetMenuDto> {
    return this.menus.setMenuBySlug(slug, query.locale);
  }
}

@ApiTags('admin: menus')
@ApiBearerAuth('staff')
@Permissions(Permission.MenusWrite)
@ApiErrors([401, 'UNAUTHORIZED'], [403, 'FORBIDDEN (needs menus:write)'])
@Controller('admin')
export class MenusAdminController {
  constructor(private readonly menus: MenusService) {}

  @Get('program-menus')
  @ApiOperation({ summary: 'All program menus, including inactive ones' })
  @ApiOkResponse({ description: 'Program menus', standardSchema: z.array(programMenuSchema) })
  programMenus(): Promise<ProgramMenuDto[]> {
    return this.menus.programMenus('bn', true);
  }

  @Post('program-menus')
  @Audited(AuditAction.MenuCreate, AuditEntity.ProgramMenu)
  @ApiOperation({ summary: 'Create the program menu of a tier' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: programMenuSchema })
  @ApiErrors([409, 'CONFLICT: the tier already has a menu'])
  createProgram(
    @Body({ schema: programMenuWriteSchema }) body: ProgramMenuWrite,
  ): Promise<ProgramMenuDto> {
    return this.menus.createProgram(body);
  }

  @Get('program-menus/:id')
  @ApiOperation({ summary: 'One program menu' })
  @ApiOkResponse({ description: 'Program menu', standardSchema: programMenuSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  programMenu(@Param('id', { schema: idParamSchema }) id: string): Promise<ProgramMenuDto> {
    return this.menus.programMenu(id);
  }

  @Patch('program-menus/:id')
  @Audited(AuditAction.MenuUpdate, AuditEntity.ProgramMenu)
  @ApiOperation({ summary: 'Update a program menu; items, when sent, replace the list' })
  @ApiOkResponse({ description: 'Updated', standardSchema: programMenuSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'])
  updateProgram(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: programMenuUpdateSchema }) body: ProgramMenuUpdate,
  ): Promise<ProgramMenuDto> {
    return this.menus.updateProgram(id, body);
  }

  @Delete('program-menus/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.MenuDelete, AuditEntity.ProgramMenu)
  @ApiOperation({ summary: 'Remove a program menu' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeProgram(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.menus.removeProgram(id);
  }

  @Patch('program-menus/:id/items/reorder')
  @Audited(AuditAction.MenuReorder, AuditEntity.ProgramMenu)
  @ApiOperation({ summary: 'Reorder the items of a program menu' })
  @ApiOkResponse({ description: 'Program menu', standardSchema: programMenuSchema })
  reorderProgramItems(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reorderSchema }) body: ReorderBody,
  ): Promise<ProgramMenuDto> {
    return this.menus.reorderProgramItems(id, body.ids);
  }

  @Get('set-menus')
  @ApiOperation({ summary: 'All set menus, including inactive ones' })
  @ApiOkResponse({ description: 'Set menus', standardSchema: z.array(setMenuSchema) })
  setMenus(): Promise<SetMenuDto[]> {
    return this.menus.setMenus('bn', true);
  }

  @Post('set-menus')
  @Audited(AuditAction.MenuCreate, AuditEntity.SetMenu)
  @ApiOperation({ summary: 'Create a set menu' })
  @ApiCreatedResponse({ description: 'Created', standardSchema: setMenuSchema })
  @ApiErrors([409, 'CONFLICT: slug taken'])
  createSet(@Body({ schema: setMenuWriteSchema }) body: SetMenuWrite): Promise<SetMenuDto> {
    return this.menus.createSet(body);
  }

  @Patch('set-menus/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.MenuReorder, AuditEntity.SetMenu)
  @ApiOperation({ summary: 'Reorder set menus' })
  @ApiNoContentResponse({ description: 'Reordered' })
  reorderSets(@Body({ schema: reorderSchema }) body: ReorderBody): Promise<void> {
    return this.menus.reorderSets(body.ids);
  }

  @Get('set-menus/:id')
  @ApiOperation({ summary: 'One set menu' })
  @ApiOkResponse({ description: 'Set menu', standardSchema: setMenuSchema })
  @ApiErrors([404, 'NOT_FOUND'])
  setMenu(@Param('id', { schema: idParamSchema }) id: string): Promise<SetMenuDto> {
    return this.menus.setMenu(id);
  }

  @Patch('set-menus/:id')
  @Audited(AuditAction.MenuUpdate, AuditEntity.SetMenu)
  @ApiOperation({ summary: 'Update a set menu; items, when sent, replace the list' })
  @ApiOkResponse({ description: 'Updated', standardSchema: setMenuSchema })
  @ApiErrors([404, 'NOT_FOUND'], [409, 'CONFLICT'])
  updateSet(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: setMenuUpdateSchema }) body: SetMenuUpdate,
  ): Promise<SetMenuDto> {
    return this.menus.updateSet(id, body);
  }

  @Delete('set-menus/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited(AuditAction.MenuDelete, AuditEntity.SetMenu)
  @ApiOperation({ summary: 'Remove a set menu' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeSet(@Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    return this.menus.removeSet(id);
  }

  @Patch('set-menus/:id/items/reorder')
  @Audited(AuditAction.MenuReorder, AuditEntity.SetMenu)
  @ApiOperation({ summary: 'Reorder the items of a set menu' })
  @ApiOkResponse({ description: 'Set menu', standardSchema: setMenuSchema })
  reorderSetItems(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reorderSchema }) body: ReorderBody,
  ): Promise<SetMenuDto> {
    return this.menus.reorderSetItems(id, body.ids);
  }
}
