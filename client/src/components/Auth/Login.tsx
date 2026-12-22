import { useEffect, useState } from 'react';
import { ErrorTypes, registerPage } from 'librechat-data-provider';
import { Button, OpenIDIcon, useToastContext } from '@librechat/client';
import { useOutletContext, useSearchParams, useLocation } from 'react-router-dom';
import type { TLoginLayoutContext } from '~/common';
import type { TranslationKeys } from '~/hooks';
import { getLoginError, persistRedirectToSession } from '~/utils';
import { ErrorMessage } from '~/components/Auth/ErrorMessage';
import SocialButton from '~/components/Auth/SocialButton';
import { useAuthContext } from '~/hooks/AuthContext';
import KeycloakForm from './KeycloakForm';
import { useLocalize } from '~/hooks';
import LoginForm from './LoginForm';

interface LoginLocationState {
  redirect_to?: string;
}

/** Error codes the server appends to the login redirect when an OAuth navigation is rejected. */
const oauthErrorKeys: Record<string, TranslationKeys> = {
  [ErrorTypes.AUTH_FAILED]: 'com_auth_error_oauth_failed',
  [ErrorTypes.AUTH_INVALID_CREDENTIALS]: 'com_auth_error_keycloak_credentials',
  [ErrorTypes.AUTH_ACCOUNT_ACTION_REQUIRED]: 'com_auth_error_keycloak_account_action',
  [ErrorTypes.AUTH_RATE_LIMITED]: 'com_auth_error_login_rl',
  [ErrorTypes.AUTH_BANNED]: 'com_auth_error_login_ban',
};

function Login() {
  const localize = useLocalize();
  const { showToast } = useToastContext();
  const { error, setError, login } = useAuthContext();
  const { startupConfig } = useOutletContext<TLoginLayoutContext>();

  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const disableAutoRedirect = searchParams.get('redirect') === 'false';

  const [isAutoRedirectDisabled, setIsAutoRedirectDisabled] = useState(disableAutoRedirect);
  const [loginMethod, setLoginMethod] = useState<'keycloak' | 'local'>('keycloak');
  const keycloakEnabled =
    startupConfig?.openidPasswordLoginEnabled === true && startupConfig.socialLoginEnabled === true;
  const localEnabled = startupConfig?.emailLoginEnabled === true;
  const showMethodChoice = keycloakEnabled && localEnabled;
  const showLocalForm = localEnabled && (!keycloakEnabled || loginMethod === 'local');

  useEffect(() => {
    const redirectTo = searchParams.get('redirect_to');
    if (redirectTo) {
      persistRedirectToSession(redirectTo);
    } else {
      const state = location.state as LoginLocationState | null;
      if (state?.redirect_to) {
        persistRedirectToSession(state.redirect_to);
      }
    }

    const oauthError = searchParams?.get('error');
    /** `hasOwn` keeps an attacker-supplied `?error=toString` off the prototype chain. */
    const oauthErrorKey =
      oauthError != null && Object.hasOwn(oauthErrorKeys, oauthError)
        ? oauthErrorKeys[oauthError]
        : undefined;
    if (oauthErrorKey != null) {
      showToast({
        message: localize(oauthErrorKey),
        status: 'error',
      });
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('error');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams, showToast, localize, location.state]);

  useEffect(() => {
    if (disableAutoRedirect) {
      setIsAutoRedirectDisabled(true);
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('redirect');
      setSearchParams(newParams, { replace: true });
    }
  }, [disableAutoRedirect, searchParams, setSearchParams]);

  const shouldAutoRedirect =
    startupConfig?.openidLoginEnabled &&
    startupConfig?.openidAutoRedirect &&
    !startupConfig?.openidPasswordLoginEnabled &&
    !localEnabled &&
    startupConfig?.serverDomain &&
    !isAutoRedirectDisabled;

  useEffect(() => {
    if (shouldAutoRedirect) {
      const path = startupConfig.openidKeycloakLoginEnabled ? 'openid/keycloak' : 'openid';
      window.location.href = `${startupConfig.serverDomain}/oauth/${path}`;
    }
  }, [shouldAutoRedirect, startupConfig]);

  if (shouldAutoRedirect) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4">
        <p className="text-lg font-semibold">
          {localize('com_ui_redirecting_to_provider', {
            0: startupConfig.openidKeycloakLoginEnabled ? 'Keycloak' : startupConfig.openidLabel,
          })}
        </p>
        <div className="mt-4">
          <SocialButton
            key="openid"
            enabled={startupConfig.openidLoginEnabled}
            serverDomain={startupConfig.serverDomain}
            oauthPath="openid"
            logoOnly={startupConfig.openidLogoOnly ? startupConfig.openidImageUrl : undefined}
            Icon={() =>
              startupConfig.openidImageUrl ? (
                <img src={startupConfig.openidImageUrl} alt="OpenID Logo" className="h-5 w-5" />
              ) : (
                <OpenIDIcon />
              )
            }
            label={startupConfig.openidLabel}
            id="openid"
          />
        </div>
      </div>
    );
  }

  return (
    <>
      {error != null && <ErrorMessage>{localize(getLoginError(error))}</ErrorMessage>}
      {showMethodChoice && (
        <div className="mt-6">
          <div role="group" aria-label={localize('com_auth_login_method')} className="flex gap-2">
            <Button
              type="button"
              variant="outline-toggle"
              className="min-w-0 flex-1 whitespace-normal"
              aria-pressed={loginMethod === 'keycloak'}
              onClick={() => {
                setError(undefined);
                setLoginMethod('keycloak');
              }}
            >
              {localize('com_auth_method_keycloak')}
            </Button>
            <Button
              type="button"
              variant="outline-toggle"
              className="min-w-0 flex-1 whitespace-normal"
              aria-pressed={loginMethod === 'local'}
              onClick={() => {
                setError(undefined);
                setLoginMethod('local');
              }}
            >
              {localize('com_auth_method_local')}
            </Button>
          </div>
          {showLocalForm && (
            <p className="text-text-secondary mt-3 text-sm">
              {localize('com_auth_method_local_description')}
            </p>
          )}
        </div>
      )}
      {keycloakEnabled && !showLocalForm && (
        <KeycloakForm serverDomain={startupConfig.serverDomain} />
      )}
      {showLocalForm && (
        <LoginForm
          onSubmit={login}
          startupConfig={startupConfig}
          error={error}
          setError={setError}
        />
      )}
      {startupConfig?.registrationEnabled === true && (!keycloakEnabled || showLocalForm) && (
        <p className="text-text-secondary my-4 text-center text-sm font-light">
          {' '}
          {localize('com_auth_no_account')}{' '}
          <a
            href={registerPage()}
            className="text-accent-primary hover:text-accent-primary-hover hover:decoration-accent-primary-hover focus:text-accent-primary-hover focus:decoration-accent-primary-hover inline-flex p-1 text-sm font-medium underline decoration-transparent transition-all duration-200"
          >
            {localize('com_auth_sign_up')}
          </a>
        </p>
      )}
    </>
  );
}

export default Login;
