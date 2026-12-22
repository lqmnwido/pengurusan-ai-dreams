import { useState } from 'react';
import { Button, Input, SecretInput, Spinner, floatingLabel } from '@librechat/client';
import { useLocalize } from '~/hooks';

export default function KeycloakForm({ serverDomain }: { serverDomain: string }) {
  const localize = useLocalize();
  const [pending, setPending] = useState(false);

  return (
    <form
      action={`${serverDomain}/oauth/openid/password`}
      method="post"
      onSubmit={() => setPending(true)}
      className="mt-6"
    >
      <div className="relative mb-4">
        <Input
          colorTransition
          id="keycloak-username"
          name="username"
          autoComplete="username"
          variant="floating"
          placeholder=" "
          required
        />
        <label htmlFor="keycloak-username" className={floatingLabel}>
          {localize('com_auth_keycloak_username')}
        </label>
      </div>
      <SecretInput
        colorTransition
        id="keycloak-password"
        name="password"
        label={localize('com_auth_password')}
        autoComplete="current-password"
        variant="floating"
        placeholder=" "
        required
      />
      <Button
        type="submit"
        aria-label={localize('com_auth_log_masuk')}
        variant="submit"
        shape="soft"
        size="auth"
        className="mt-6 w-full"
        disabled={pending}
      >
        {pending ? <Spinner /> : localize('com_auth_log_masuk')}
      </Button>
    </form>
  );
}
