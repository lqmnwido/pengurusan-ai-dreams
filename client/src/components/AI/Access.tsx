import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@librechat/client';
import { Permissions, PermissionTypes, SystemRoles } from 'librechat-data-provider';
import CreateKeyDialog from '~/components/Nav/SettingsTabs/ApiKeys/CreateKeyDialog';
import PermissionSettings from '~/components/Nav/SettingsTabs/ApiKeys/Admin';
import { useAuthContext, useHasAccess, useLocalize } from '~/hooks';
import KeyList from '~/components/Nav/SettingsTabs/ApiKeys/List';

export default function Access({ permissions = false }: { permissions?: boolean }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [createOpen, setCreateOpen] = useState(false);
  const canUse = useHasAccess({
    permissionType: PermissionTypes.REMOTE_AGENTS,
    permission: Permissions.USE,
  });
  const canCreate = useHasAccess({
    permissionType: PermissionTypes.REMOTE_AGENTS,
    permission: Permissions.CREATE,
  });

  if (permissions) {
    return user?.role === SystemRoles.ADMIN ? (
      <section className="space-y-4">
        <p className="text-text-secondary text-sm">{localize('com_ai_permissions_description')}</p>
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
      <p className="text-text-secondary text-sm">{localize('com_ai_credentials_description')}</p>
      {canCreate && (
        <Button onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          {localize('com_ui_create_api_key')}
        </Button>
      )}
      <KeyList canCreate={canCreate} onCreate={() => setCreateOpen(true)} />
      {canCreate && <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} />}
    </section>
  );
}
