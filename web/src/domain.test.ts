import { describe, expect, it } from 'vitest';
import { loginSchema, messagePageSchema, productSchema, productResponseSchema, registrationSchema } from './domain';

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
    const good = { id: '9d2e4c61-3a5b-4f7c-8e9d-1a2b3c4d5e6f', title: 'Lampe', description: 'Objet utile', price: '12.50', currency: 'MAD', categoryId: '0b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', seller: { id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', displayName: 'Membre' }, createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z' };
    expect(productResponseSchema.safeParse(good).success).toBe(true);
    expect(productResponseSchema.safeParse({ ...good, currency: 'USD' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'bad', password: 'x' }).success).toBe(false);
  });

  it('rejects message history with duplicate or descending sequence numbers', () => {
    const message = (seq: number) => ({
      id: `9d2e4c61-3a5b-4f7c-8e9d-${String(seq).padStart(12, '0')}`,
      conversationId: '0b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
      senderId: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
      body: `message ${seq}`, clientMessageId: `2b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a${String(seq).padStart(2, '0')}`,
      seq, createdAt: '2026-01-01T12:00:00.000Z',
    });
    expect(messagePageSchema.safeParse({ items: [message(2), message(3)], nextCursor: null }).success).toBe(true);
    expect(messagePageSchema.safeParse({ items: [message(2), message(2)], nextCursor: null }).success).toBe(false);
    expect(messagePageSchema.safeParse({ items: [message(3), message(2)], nextCursor: null }).success).toBe(false);
  });
});
