import { signInSchema, signUpSchema } from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { isPersonal, meQuery, post } from '../api.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { PageTitle, textLink } from '../components/ui.tsx';

/** After the cookie is set, loading the user makes VisitorsOnly move on to the next page. */
function useEnter() {
  const queryClient = useQueryClient();
  return async (path: string, body: unknown) => {
    await post(path, body);
    // Whoever used this tab before may have been signed out without a visit to the settings.
    queryClient.removeQueries({ predicate: isPersonal });
    await queryClient.fetchQuery({ ...meQuery, staleTime: 0 });
  };
}

export function SignInPage() {
  const enter = useEnter();
  const { search } = useLocation();
  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageTitle tab="Sign in">Sign in</PageTitle>
      <div className="panel p-5 sm:p-6">
        <FieldsForm
          schema={signInSchema}
          fields={[
            { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
            {
              name: 'password',
              label: 'Password',
              type: 'password',
              autoComplete: 'current-password',
            },
          ]}
          submitLabel="Sign in"
          busyLabel="Signing in…"
          onSubmit={(values) => enter('/auth/sign-in', values)}
        >
          <p>
            <Link to="/forgot-password" className={textLink}>
              Forgot your password?
            </Link>
          </p>
        </FieldsForm>
      </div>
      <p className="text-muted">
        New here?{' '}
        <Link to={`/signup${search}`} className={textLink}>
          Create an account
        </Link>
      </p>
    </div>
  );
}

export function SignUpPage() {
  const enter = useEnter();
  const { search } = useLocation();
  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageTitle tab="Create account">Create your account</PageTitle>
      <div className="panel p-5 sm:p-6">
        <FieldsForm
          schema={signUpSchema}
          fields={[
            {
              name: 'username',
              label: 'Username',
              autoComplete: 'username',
              hint: 'Other players see this. It cannot be changed later.',
            },
            {
              name: 'email',
              label: 'Email',
              type: 'email',
              autoComplete: 'email',
              hint: 'Used to sign in. Other players never see it.',
            },
            {
              name: 'password',
              label: 'Password',
              type: 'password',
              autoComplete: 'new-password',
              hint: 'At least 10 characters.',
            },
          ]}
          submitLabel="Create account"
          busyLabel="Creating account…"
          onSubmit={(values) => enter('/auth/sign-up', values)}
        />
      </div>
      <p className="text-muted">
        Already have an account?{' '}
        <Link to={`/signin${search}`} className={textLink}>
          Sign in
        </Link>
      </p>
    </div>
  );
}
