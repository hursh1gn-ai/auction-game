import { requestResetSchema, resetPasswordSchema } from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { meQuery, post } from '../api.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { Notice, PageTitle, primaryButton, textLink } from '../components/ui.tsx';

export function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageTitle tab="Reset password">Reset your password</PageTitle>
      <div className="panel p-5 sm:p-6">
        <FieldsForm
          schema={requestResetSchema}
          fields={[
            {
              name: 'email',
              label: 'Email',
              type: 'email',
              autoComplete: 'email',
              hint: 'We will send a link that works for one hour.',
            },
          ]}
          submitLabel="Send reset link"
          busyLabel="Sending…"
          success="If that email has an account, a reset link is on its way."
          onSubmit={async (values) => {
            await post('/auth/request-password-reset', values);
          }}
        />
      </div>
      <p>
        <Link to="/signin" className={textLink}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export function ResetPasswordPage() {
  const queryClient = useQueryClient();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token'));
  const [done, setDone] = useState(false);
  // Keeps the token out of the browser history.
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  if (done) {
    return (
      <div className="mx-auto max-w-md space-y-6">
        <PageTitle tab="Password changed">Password changed</PageTitle>
        <Notice kind="good">You have been signed out everywhere.</Notice>
        <Link to="/signin" className={primaryButton}>
          Sign in with your new password
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageTitle tab="Choose a password">Choose a new password</PageTitle>
      {token ? (
        <div className="panel p-5 sm:p-6">
          <FieldsForm
            schema={resetPasswordSchema}
            extra={{ token }}
            fields={[
              {
                name: 'newPassword',
                label: 'New password',
                type: 'password',
                autoComplete: 'new-password',
                hint: 'At least 10 characters.',
              },
            ]}
            submitLabel="Change password"
            busyLabel="Changing…"
            onSubmit={async (values) => {
              await post('/auth/reset-password', values);
              setDone(true);
              await queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
            }}
          />
        </div>
      ) : (
        <Notice kind="bad">This link is incomplete.</Notice>
      )}
      <p>
        <Link to="/forgot-password" className={textLink}>
          Send a new link
        </Link>
      </p>
    </div>
  );
}
