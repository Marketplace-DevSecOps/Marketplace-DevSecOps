import { z } from 'zod';

export const categoryList = ['Électronique', 'Maison', 'Sport', 'Livres', 'Mode'] as const;
export type Category = (typeof categoryList)[number];
export type User = { id: string; name: string; email: string };
export type Product = {
  id: string; title: string; description: string; price: string; currency: 'MAD'; category: Category;
  seller: string; ownerId?: string; active: boolean;
};

export const registrationSchema = z.object({
  name: z.string().trim().min(2, 'Saisissez au moins 2 caractères.').max(60),
  email: z.string().trim().email('Adresse e-mail invalide.').max(254),
  password: z.string().min(12, '12 caractères minimum.').max(128),
  confirmation: z.string(),
}).refine((value) => value.password === value.confirmation, {
  path: ['confirmation'], message: 'Les mots de passe ne correspondent pas.',
});

export const loginSchema = z.object({ email: z.string().trim().email('Adresse e-mail invalide.').max(254), password: z.string().min(1, 'Saisissez votre mot de passe.').max(128) });

export const productSchema = z.object({
  title: z.string().trim().min(3, 'Le titre doit contenir au moins 3 caractères.').max(90),
  description: z.string().trim().min(10, 'La description doit contenir au moins 10 caractères.').max(1500),
  category: z.enum(categoryList),
  price: z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/, 'Saisissez un prix valide, avec au plus deux décimales.')
    .refine((value) => Number(value) > 0, 'Le prix doit être supérieur à zéro.'),
});

export const productResponseSchema = z.object({
  id: z.string().min(1), title: z.string().max(90), description: z.string().max(1500),
  price: z.string().regex(/^\d+(?:\.\d{1,2})?$/), currency: z.literal('MAD'),
  category: z.enum(categoryList), seller: z.string().max(60), active: z.boolean(),
});
