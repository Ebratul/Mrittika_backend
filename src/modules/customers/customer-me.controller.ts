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
  Put,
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

import { Audiences, CurrentCustomer } from '../../common/auth/decorators.js';
import { Audience, type CustomerPrincipal } from '../../common/auth/principal.js';
import { ApiErrors } from '../auth/api-docs.js';
import type { LocaleQuery, ProductCard } from '../catalog/catalog.interface.js';
import { localeQuerySchema, productCardSchema } from '../catalog/catalog.schemas.js';
import { AddressesService } from './addresses.service.js';
import type {
  AddressCreateBody,
  AddressDto,
  AddressUpdateBody,
  ProfileDto,
  ProfileUpdateBody,
  WishlistMergeBody,
} from './customer.interface.js';
import {
  addressCreateSchema,
  addressSchema,
  addressUpdateSchema,
  idParamSchema,
  profileSchema,
  profileUpdateSchema,
  wishlistMergeSchema,
} from './customer.schemas.js';
import { CustomersService } from './customer.service.js';
import { WishlistService } from './wishlist.service.js';

@ApiTags('customers: me')
@ApiBearerAuth('customer')
@Audiences(Audience.Customer)
@ApiErrors([401, 'UNAUTHORIZED or TOKEN_INVALID (customer token required)'])
@Controller('customers/me')
export class CustomerMeController {
  constructor(
    private readonly customers: CustomersService,
    private readonly addresses: AddressesService,
    private readonly wishlist: WishlistService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My profile with saved addresses' })
  @ApiOkResponse({ description: 'Profile', standardSchema: profileSchema })
  profile(@CurrentCustomer() customer: CustomerPrincipal): Promise<ProfileDto> {
    return this.customers.profile(customer.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update my name or email' })
  @ApiOkResponse({ description: 'Updated profile', standardSchema: profileSchema })
  @ApiErrors([400, 'VALIDATION_FAILED (unknown fields are rejected)'])
  updateProfile(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Body({ schema: profileUpdateSchema }) body: ProfileUpdateBody,
  ): Promise<ProfileDto> {
    return this.customers.updateProfile(customer.id, body);
  }

  @Get('addresses')
  @ApiOperation({ summary: 'My saved addresses, default first' })
  @ApiOkResponse({ description: 'Addresses', standardSchema: z.array(addressSchema) })
  listAddresses(@CurrentCustomer() customer: CustomerPrincipal): Promise<AddressDto[]> {
    return this.addresses.list(customer.id);
  }

  @Post('addresses')
  @ApiOperation({
    summary: 'Save an address',
    description: 'The first address becomes the default; isDefault: true moves the default here.',
  })
  @ApiCreatedResponse({ description: 'Saved', standardSchema: addressSchema })
  @ApiErrors(
    [400, 'VALIDATION_FAILED'],
    [422, 'UNPROCESSABLE: zone not served or too many addresses'],
  )
  createAddress(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Body({ schema: addressCreateSchema }) body: AddressCreateBody,
  ): Promise<AddressDto> {
    return this.addresses.create(customer.id, body);
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Update one of my addresses' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated', standardSchema: addressSchema })
  @ApiErrors(
    [404, 'NOT_FOUND (also for another customer’s address)'],
    [422, 'UNPROCESSABLE: zone not served'],
  )
  updateAddress(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: addressUpdateSchema }) body: AddressUpdateBody,
  ): Promise<AddressDto> {
    return this.addresses.update(customer.id, id, body);
  }

  @Delete('addresses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove one of my addresses' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors([404, 'NOT_FOUND'])
  removeAddress(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('id', { schema: idParamSchema }) id: string,
  ): Promise<void> {
    return this.addresses.remove(customer.id, id);
  }

  @Get('wishlist')
  @ApiOperation({
    summary: 'My wishlist, most recently saved first',
    description:
      'Product cards as in the catalogue listing. Products that are hidden or removed are left out.',
  })
  @ApiOkResponse({ description: 'Saved products', standardSchema: z.array(productCardSchema) })
  @ApiErrors([400, 'VALIDATION_FAILED'])
  listWishlist(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<ProductCard[]> {
    return this.wishlist.list(customer.id, query.locale);
  }

  @Put('wishlist/:productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Save a product to my wishlist',
    description: 'Idempotent: saving a product that is already saved changes nothing.',
  })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Saved' })
  @ApiErrors([404, 'NOT_FOUND: unknown, hidden or removed product'])
  addToWishlist(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('productId', { schema: idParamSchema }) productId: string,
  ): Promise<void> {
    return this.wishlist.add(customer.id, productId);
  }

  @Delete('wishlist/:productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a product from my wishlist',
    description: 'Idempotent: removing a product that is not saved also answers 204.',
  })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Removed' })
  removeFromWishlist(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('productId', { schema: idParamSchema }) productId: string,
  ): Promise<void> {
    return this.wishlist.remove(customer.id, productId);
  }

  @Post('wishlist/merge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Merge the device wishlist into my account',
    description:
      'Called after sign-in with the product ids saved in the browser (at most 100). Existing products are added, unknown ids are skipped, and the merged list is returned.',
  })
  @ApiOkResponse({ description: 'Merged wishlist', standardSchema: z.array(productCardSchema) })
  @ApiErrors([
    400,
    'VALIDATION_FAILED: more than 100 ids, an id that is not a uuid, unknown fields',
  ])
  mergeWishlist(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Body({ schema: wishlistMergeSchema }) body: WishlistMergeBody,
    @Query({ schema: localeQuerySchema }) query: LocaleQuery,
  ): Promise<ProductCard[]> {
    return this.wishlist.merge(customer.id, body.productIds, query.locale);
  }
}
