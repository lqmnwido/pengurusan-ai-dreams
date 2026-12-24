import { useMemo, useEffect, useRef } from 'react';
import { v4 } from 'uuid';
import { useNavigate } from 'react-router-dom';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { getModelTestPath } from '../modules';
import { useAuthContext } from '~/hooks';

export type TestTarget = { agentId: string } | { endpoint: string; model: string };
interface TestDraft {
  id: string;
  ownerId: string;
  prompt: string;
  source: string;
  target?: TestTarget;
}
// Handoffs live only in memory. Prompt content never enters URLs or browser storage.
const draftAtom = atom<TestDraft | null>(null);

export function useTestTransfer() {
  const { user } = useAuthContext();
  const setDraft = useSetAtom(draftAtom);
  const navigate = useNavigate();
  return (prompt: string, source: string, target?: TestTarget) => {
    if (!user?.id) return;
    setDraft({ id: v4(), ownerId: user.id, prompt, source, target });
    if (target && 'agentId' in target) {
      navigate(`/ai/testing/agents?${new URLSearchParams({ agent: target.agentId })}`);
      return;
    }
    navigate(target ? getModelTestPath(target.endpoint, target.model) : '/ai/testing/playground');
  };
}

export function useTestInput(target: TestTarget) {
  const { user } = useAuthContext();
  const draft = useAtomValue(draftAtom);
  const setDraft = useSetAtom(draftAtom);
  const sameTarget =
    !draft?.target ||
    ('agentId' in target
      ? 'agentId' in draft.target && draft.target.agentId === target.agentId
      : 'endpoint' in draft.target &&
        draft.target.endpoint === target.endpoint &&
        draft.target.model === target.model);
  const initial = useRef(draft?.ownerId === user?.id && sameTarget ? draft : null);
  const state = useMemo(
    () => atom({ prompt: initial.current?.prompt ?? '', source: initial.current?.source ?? '' }),
    [],
  );
  useEffect(() => {
    const incoming = initial.current;
    if (incoming) setDraft((current) => (current?.id === incoming.id ? null : current));
  }, [setDraft]);
  return useAtom(state);
}
