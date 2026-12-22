import React from 'react';
import { buttonVariants } from '@librechat/client';

const SocialButton = ({ id, enabled, serverDomain, oauthPath, Icon, label, logoOnly = '' }) => {
  if (!enabled) {
    return null;
  }

  return (
    <div className="mt-2 flex gap-x-2">
      <a
        aria-label={`${label}`}
        className={
          logoOnly
            ? buttonVariants({
                variant: 'outline',
                shape: 'soft',
                size: 'auth',
                className: 'border-accent-primary! bg-surface-fixed! w-full',
              })
            : 'border-border-light bg-surface-primary text-text-primary hover:bg-surface-tertiary flex w-full items-center space-x-3 rounded-2xl border px-5 py-3 transition-colors duration-200'
        }
        href={`${serverDomain}/oauth/${oauthPath}`}
        data-testid={id}
      >
        {logoOnly ? (
          <img src={logoOnly} alt="" className="h-5 w-auto" />
        ) : (
          <>
            <Icon />
            <p>{label}</p>
          </>
        )}
      </a>
    </div>
  );
};

export default SocialButton;
