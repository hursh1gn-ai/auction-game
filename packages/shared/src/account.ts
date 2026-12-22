import { z } from 'zod';

export const avatarKeys = [
  'comet',
  'crown',
  'flame',
  'gem',
  'leaf',
  'moon',
  'star',
  'wave',
] as const;
export const avatarKeySchema = z.enum(avatarKeys);
export type AvatarKey = z.infer<typeof avatarKeySchema>;

export const DISPLAY_NAME_COOLDOWN_DAYS = 7;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter an email address like name@example.com.'));

const newPasswordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use at most 128 characters.');

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters.')
  .max(20, 'Use at most 20 characters.')
  .regex(/^[a-zA-Z0-9_]+$/, 'Use only letters, numbers and underscores.');

export const displayNameSchema = z
  .string()
  .normalize('NFKC')
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(24, 'Use at most 24 characters.')
  .regex(
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u,
    "Start with a letter or number. Spaces and . _ ' - are allowed after that.",
  );

export const signUpSchema = z.strictObject({
  username: usernameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});
export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128, 'Use at most 128 characters.'),
});
export const requestResetSchema = z.strictObject({ email: emailSchema });
export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(200),
  newPassword: newPasswordSchema,
});
export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: newPasswordSchema,
});

export const updateProfileSchema = z
  .strictObject({ displayName: displayNameSchema, avatarKey: avatarKeySchema })
  .partial();
export const settingsSchema = z.strictObject({ reducedMotion: z.boolean() });

export const userRoles = ['PLAYER', 'MODERATOR', 'ADMIN'] as const;
export const userRoleSchema = z.enum(userRoles);
export type UserRole = z.infer<typeof userRoleSchema>;

/** Only ever sent to the account's owner. */
export const meSchema = z.object({
  id: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  avatarKey: avatarKeySchema,
  email: z.string(),
  role: userRoleSchema,
  createdAt: z.iso.datetime(),
  /** Null when the display name can be changed now. */
  displayNameLockedUntil: z.iso.datetime().nullable(),
  settings: settingsSchema,
});
export type Me = z.infer<typeof meSchema>;
