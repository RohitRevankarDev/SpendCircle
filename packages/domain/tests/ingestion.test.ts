import { describe, it, expect } from 'vitest';
import { parseIndianNotification, categorizeMerchant } from '../src/index.ts';

describe('parseIndianNotification', () => {
  it('parses a UPI debit', () => {
    const p = parseIndianNotification('Rs.150.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@upi (UPI Ref No 123456789012).');
    expect(p).toEqual({ amountPaise: 15000, direction: 'debit', merchant: 'swiggy@upi', reference: '123456789012', accountLast4: '1234', confidence: 95 });
  });
  it('parses a card spend', () => {
    const p = parseIndianNotification('INR 1,250.00 spent on HDFC Bank Card XX5678 at AMAZON on 2026-12-12. Avl Limit INR 50,000');
    expect(p?.amountPaise).toBe(125000);
    expect(p?.direction).toBe('debit');
    expect(p?.merchant).toBe('AMAZON');
    expect(p?.accountLast4).toBe('5678');
    expect(p?.reference).toBeNull();
  });
  it('parses a UPI credit', () => {
    const p = parseIndianNotification('Rs 500 credited to a/c **1234 on 13-12-2026 by UPI from rahul@oksbi. UPI Ref 998877665544');
    expect(p?.direction).toBe('credit');
    expect(p?.amountPaise).toBe(50000);
    expect(p?.merchant).toBe('rahul@oksbi');
    expect(p?.reference).toBe('998877665544');
  });
  it('parses a short app notification', () => {
    const p = parseIndianNotification('Paid Rs.89 to Zomato via UPI. Ref 112233445566');
    expect(p?.merchant).toBe('Zomato');
    expect(p?.amountPaise).toBe(8900);
  });
  it('returns null rather than guessing', () => {
    expect(parseIndianNotification('Your OTP is 123456')).toBeNull();
    expect(parseIndianNotification('Rs 100 debited and credited back')).toBeNull();
  });
});

describe('categorizeMerchant', () => {
  it('uses keyword defaults', () => {
    expect(categorizeMerchant('swiggy@upi')).toBe('food');
    expect(categorizeMerchant('BigBasket')).toBe('groceries');
    expect(categorizeMerchant('Netflix')).toBe('subscriptions');
    expect(categorizeMerchant('9876543210@ybl')).toBe('transfers');
    expect(categorizeMerchant('Some Shop')).toBe('other');
    expect(categorizeMerchant(null)).toBe('other');
  });
});
