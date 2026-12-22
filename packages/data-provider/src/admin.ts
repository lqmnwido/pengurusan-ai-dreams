import { z } from 'zod';

export const adminUserPageSchema = z.object({
  users: z.array(
    z.object({ id: z.string(), name: z.string(), email: z.string(), role: z.string() }),
  ),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export const adminRolePageSchema = z.object({
  roles: z.array(z.object({ name: z.string() })),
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
