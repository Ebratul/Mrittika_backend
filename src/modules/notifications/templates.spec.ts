import { describe, expect, it } from 'vitest';

import { isTemplateKey, render, TEMPLATE_KEYS } from './templates.js';

describe('notification templates', () => {
  it('has a Bangla and an English text for every event', () => {
    expect(TEMPLATE_KEYS).toEqual([
      'order.received',
      'order.confirmed',
      'order.out_for_delivery',
      'order.delivered',
      'booking.received',
      'booking.quoted',
      'booking.confirmed',
    ]);
    expect(isTemplateKey('order.delivered')).toBe(true);
    expect(isTemplateKey('otp.code')).toBe(false);
  });

  it('writes the final total in the language of the order', () => {
    const vars = {
      orderNo: 'MCS-000123',
      deliveryCharge: '150.00',
      total: '4150.00',
      trackUrl: null,
    };
    expect(render('order.confirmed', 'bn', vars)).toBe(
      'মৃত্তিকা: অর্ডার MCS-000123 কনফার্ম হয়েছে। ডেলিভারি চার্জ ৳১৫০, সর্বমোট ৳৪,১৫০।',
    );
    expect(
      render('order.confirmed', 'en', { ...vars, trackUrl: 'https://example.com/track' }),
    ).toBe(
      'Mrittika: order MCS-000123 is confirmed. Delivery charge ৳150, total ৳4,150. Track: https://example.com/track',
    );
  });

  it('names the rider when there is one and dates events in Dhaka time', () => {
    expect(
      render('order.out_for_delivery', 'en', {
        orderNo: 'MCS-000123',
        riderName: 'Rifat',
        riderPhone: '01812345678',
        due: '3650',
      }),
    ).toBe('Mrittika: order MCS-000123 is on its way. Rider Rifat (01812345678). Due ৳3,650.');
    expect(
      render('booking.received', 'en', {
        bookingRef: 'B-1A2B3C',
        eventDate: '2026-12-11T19:00:00.000Z',
      }),
    ).toContain('12 December 2026');
  });
});
