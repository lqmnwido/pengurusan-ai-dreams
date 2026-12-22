import { Suspense } from 'react';
import { atom } from 'jotai';
import { useForm } from 'react-hook-form';
import { Spinner } from '@librechat/client';
import { ChatProvider } from '@librechat/chat/react';
import type { NavLink, ChatFormValues } from '~/common';
import { ChatFormProvider, ActivePanelProvider } from '~/Providers';
import BottomBar from './mobile/BottomBar';
import { useLocalize } from '~/hooks';

export const historyOpenAtom = atom(true);

export default function History({ link, mobile }: { link: NavLink; mobile: boolean }) {
  const localize = useLocalize();
  const form = useForm<ChatFormValues>({ defaultValues: { text: '' } });
  const Component = link.Component;

  return (
    <div data-testid="chat-history-panel" className="h-full min-h-0 overflow-hidden">
      <ChatFormProvider {...form}>
        <ChatProvider index={0}>
          <ActivePanelProvider>
            <Suspense
              fallback={
                <div role="status" className="flex h-full items-center justify-center gap-2">
                  <Spinner size={20} />
                  <span className="sr-only">{localize('com_ui_loading')}</span>
                </div>
              }
            >
              <div className="flex h-full min-h-0 flex-col">
                <div className="min-h-0 flex-1">{Component && <Component />}</div>
                {mobile && <BottomBar links={[link]} />}
              </div>
            </Suspense>
          </ActivePanelProvider>
        </ChatProvider>
      </ChatFormProvider>
    </div>
  );
}
