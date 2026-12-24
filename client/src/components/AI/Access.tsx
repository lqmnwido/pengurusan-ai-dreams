import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { atom, useAtom } from 'jotai';
import { Button } from '@librechat/client';
import { Permissions, PermissionTypes, SystemRoles } from 'librechat-data-provider';
import CreateKeyDialog from '~/components/Nav/SettingsTabs/ApiKeys/CreateKeyDialog';
import PermissionSettings from '~/components/Nav/SettingsTabs/ApiKeys/Admin';
import { useAuthContext, useHasAccess, useLocalize } from '~/hooks';
import KeyList from '~/components/Nav/SettingsTabs/ApiKeys/List';
import Heading from './workspace/Heading';

export default function Access({ permissions = false }: { permissions?: boolean }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const state = useMemo(() => atom(false), []);
  const [createOpen, setCreateOpen] = useAtom(state);
  const canUse = useHasAccess({
    permissionType: PermissionTypes.REMOTE_AGENTS,
    permission: Permissions.USE,
  });
  const canCreate = useHasAccess({
    permissionType: PermissionTypes.REMOTE_AGENTS,
    permission: Permissions.CREATE,
  });

  if (permissions) {
    return user?.role === SystemRoles.ADMIN && user.isSuperAdmin === true ? (
      <section className="space-y-4">
        <Heading
          title={localize('com_ai_permissions')}
          description={localize('com_ai_permissions_description')}
        />
        <PermissionSettings />
      </section>
    ) : (
      <p role="status">{localize('com_ai_permission_required')}</p>
    );
  }

  if (!canUse) {
    return <p role="status">{localize('com_ai_permission_required')}</p>;
  }

  return (
    <section className="space-y-4">
      <Heading
        title={localize('com_ai_credentials')}
        description={localize('com_ai_credentials_description')}
      >
        {canCreate && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden="true" className="size-4" />
            {localize('com_ui_create_api_key')}
          </Button>
        )}
      </Heading>
      <KeyList canCreate={canCreate} onCreate={() => setCreateOpen(true)} />
      {canCreate && <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} />}
    </section>
  );
}
