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
import { AddressesService } from './addresses.service.js';
import {
  type AddressCreateBody,
  addressCreateSchema,
  type AddressDto,
  addressSchema,
  type AddressUpdateBody,
  addressUpdateSchema,
  idParamSchema,
  type ProfileDto,
  profileSchema,
  type ProfileUpdateBody,
  profileUpdateSchema,
} from './customers.schemas.js';
import { CustomersService } from './customers.service.js';

@ApiTags('customers: me')
@ApiBearerAuth('customer')
@Audiences(Audience.Customer)
@ApiErrors([401, 'UNAUTHORIZED or TOKEN_INVALID (customer token required)'])
@Controller('customers/me')
export class CustomerMeController {
  constructor(
    private readonly customers: CustomersService,
    private readonly addresses: AddressesService,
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
}
