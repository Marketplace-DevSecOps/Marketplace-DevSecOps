import { describe, expect, it } from 'vitest';
import { loginSchema, productSchema, productResponseSchema, registrationSchema } from './domain';

describe('client input and DTO schemas', () => {
  it('requires a long password and matching confirmation at registration', () => {
    expect(registrationSchema.safeParse({ name: 'Hanane', email: 'hanane@example.test', password: 'shortpass', confirmation: 'shortpass' }).success).toBe(false);
    expect(registrationSchema.safeParse({ name: 'Hanane', email: 'hanane@example.test', password: 'LongEnoughPass1', confirmation: 'LongEnoughPass2' }).success).toBe(false);
    expect(registrationSchema.safeParse({ name: 'Hanane', email: 'hanane@example.test', password: 'LongEnoughPass1', confirmation: 'LongEnoughPass1' }).success).toBe(true);
  });

  it('accepts a positive price with up to two decimals and rejects malformed values', () => {
    const valid = { title: 'Lampe en bois', description: 'Lampe artisanale en très bon état.', category: 'Maison', price: '120.50' };
    expect(productSchema.safeParse(valid).success).toBe(true);
    expect(productSchema.safeParse({ ...valid, price: '1.999' }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, price: '0' }).success).toBe(false);
  });

  it('rejects external response DTOs with unexpected currency or invalid shape', () => {
    const good = { id: 'p1', title: 'Lampe', description: 'Objet utile', price: '12.50', currency: 'MAD', category: 'Maison', seller: 'Membre', active: true };
    expect(productResponseSchema.safeParse(good).success).toBe(true);
    expect(productResponseSchema.safeParse({ ...good, currency: 'USD' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'bad', password: 'x' }).success).toBe(false);
  });
});
