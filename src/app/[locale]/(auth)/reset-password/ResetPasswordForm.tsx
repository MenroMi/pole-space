'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { resetPasswordAction } from '@/features/auth/actions';
import { applyPasswordComplexity } from '@/features/auth/lib/validation';
import { Link } from '@/i18n/navigation';
import { PasswordInput } from '@/shared/components/PasswordInput';
import { SERVICE_UNAVAILABLE, TOO_MANY_REQUESTS } from '@/shared/lib/error-codes';

export default function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth.resetPassword');
  const te = useTranslations('auth.errors');

  const schema = useMemo(
    () =>
      z
        .object({
          password: z
            .string()
            .min(8, t('passwordMinLength'))
            .max(100)
            .superRefine(applyPasswordComplexity),
          confirmPassword: z.string(),
        })
        .refine((d) => d.password === d.confirmPassword, {
          message: t('passwordsDoNotMatch'),
          path: ['confirmPassword'],
        }),
    [t],
  );

  type FormData = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    const result = await resetPasswordAction(token, data.password);
    if (!result?.error) return;
    // Only a bad or expired token needs the "request a new link" CTA.
    if (result.error === SERVICE_UNAVAILABLE) {
      setError('root', { type: 'service', message: te('serviceUnavailable') });
    } else if (result.error === TOO_MANY_REQUESTS) {
      setError('root', { type: 'service', message: te('tooManyRequests') });
    } else if (result.error === 'expired' || result.error === 'invalid') {
      setError('root', { type: 'token', message: t('invalidToken') });
    } else {
      setError('root', { type: 'service', message: te('generic') });
    }
  };

  return (
    <div className="w-full max-w-sm animate-fade-in-up space-y-10">
      <div className="space-y-1.5">
        <h2 className="font-display text-4xl font-light tracking-tight text-on-surface lowercase">
          {t('heading')}
        </h2>
        <p className="text-sm text-on-surface-variant">{t('subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        <div className="space-y-6">
          <div className="group">
            <label
              htmlFor="password"
              className="mb-1 block text-[10px] font-medium tracking-widest text-outline-variant uppercase transition-colors duration-200 group-focus-within:text-primary"
            >
              {t('passwordLabel')}
            </label>
            <PasswordInput
              id="password"
              placeholder="••••••••"
              aria-describedby={errors.password ? 'password-error' : undefined}
              aria-invalid={!!errors.password}
              {...register('password')}
            />
            {errors.password && (
              <p
                id="password-error"
                role="alert"
                className="mt-1.5 text-xs tracking-wide text-red-400/80"
              >
                {errors.password.message}
              </p>
            )}
          </div>

          <div className="group">
            <label
              htmlFor="confirmPassword"
              className="mb-1 block text-[10px] font-medium tracking-widest text-outline-variant uppercase transition-colors duration-200 group-focus-within:text-primary"
            >
              {t('confirmPasswordLabel')}
            </label>
            <PasswordInput
              id="confirmPassword"
              placeholder="••••••••"
              aria-describedby={errors.confirmPassword ? 'confirm-error' : undefined}
              aria-invalid={!!errors.confirmPassword}
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p
                id="confirm-error"
                role="alert"
                className="mt-1.5 text-xs tracking-wide text-red-400/80"
              >
                {errors.confirmPassword.message}
              </p>
            )}
          </div>
        </div>

        {errors.root && (
          <p role="alert" className="text-sm text-red-400">
            {errors.root.message}
            {errors.root.type === 'token' && (
              <>
                {' '}
                <Link href="/forgot-password" className="underline hover:text-red-300">
                  {t('requestNewLink')}
                </Link>
              </>
            )}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="kinetic-gradient w-full cursor-pointer rounded-md py-4 text-xs font-bold tracking-widest text-on-primary uppercase shadow-[0_4px_16px_-2px_rgba(132,88,179,0.4)] hover:scale-[1.01] hover:shadow-[0_6px_20px_-2px_rgba(220,184,255,0.5)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
        >
          {isSubmitting ? t('submitting') : t('submit')}
        </button>
      </form>

      <Link
        href="/login"
        className="block text-center text-xs text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
      >
        {t('backToSignIn')}
      </Link>
    </div>
  );
}
