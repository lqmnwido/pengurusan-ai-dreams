import { z } from 'zod';

export const adminUserPageSchema = z.object({
  users: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.string(),
      provider: z.string().optional(),
      createdAt: z.string().optional(),
    }),
  ),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export const adminRolePageSchema = z.object({
  roles: z.array(z.object({ name: z.string(), description: z.string().optional() })),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type AdminAiUser = z.infer<typeof adminUserPageSchema>['users'][number];
export type AdminAiUserPage = z.infer<typeof adminUserPageSchema>;
export type AdminAiRolePage = z.infer<typeof adminRolePageSchema>;
export interface AdminAiRoleAssignment {
  userId: string;
  role: string;
  previousRole: string;
}

export const adminEntityInputSchema = z.object({
  name: z.string().trim().min(1).max(500),
  description: z.string().trim().max(2000).default(''),
});
export const adminGroupSchema = z.object({
  _id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  source: z.enum(['local', 'entra', 'ldap']).default('local'),
  memberIds: z.array(z.string()).default([]),
});
export const adminGroupPageSchema = z.object({
  groups: z.array(adminGroupSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export const adminGroupMemberPageSchema = z.object({
  members: z.array(z.object({ userId: z.string(), name: z.string(), email: z.string() })),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type AdminAiRole = AdminAiRolePage['roles'][number];
export type AdminAiGroup = z.infer<typeof adminGroupSchema>;
export type AdminAiEntityInput = z.infer<typeof adminEntityInputSchema>;
