import { useMemo, useEffect } from 'react';
import copy from 'copy-to-clipboard';
import { atom, useAtom } from 'jotai';
import { Button } from '@librechat/client';
import { Check, Copy as CopyIcon } from 'lucide-react';
import { useLocalize } from '~/hooks';

export default function Copy({ text }: { text: string }) {
  const localize = useLocalize();
  const state = useMemo(() => atom(false), []);
  const [copied, setCopied] = useAtom(state);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied, setCopied]);
  const Icon = copied ? Check : CopyIcon;
  return (
    <Button type="button" size="sm" variant="ghost" onClick={() => setCopied(copy(text))}>
      <span className="flex items-center gap-2">
        <Icon size={15} aria-hidden="true" />
        {localize(copied ? 'com_ui_copied' : 'com_ui_copy')}
      </span>
    </Button>
  );
}
