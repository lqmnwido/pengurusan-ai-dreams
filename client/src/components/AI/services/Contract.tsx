import { useMemo, useRef } from 'react';
import { atom, useAtom } from 'jotai';
import { Label, Switch, Textarea } from '@librechat/client';
import { apiServiceContractSchema } from 'librechat-data-provider';
import type { ApiServiceDraft } from 'librechat-data-provider';
import { useLocalize } from '~/hooks';

type Contract = NonNullable<ApiServiceDraft['contract']>;
export default function ContractEditor({
  value,
  change,
  validity,
}: {
  value: ApiServiceDraft['contract'];
  change: (value: ApiServiceDraft['contract']) => void;
  validity: (valid: boolean) => void;
}) {
  const localize = useLocalize();
  const initial = useRef(value).current;
  const state = useMemo(
    () =>
      atom({
        enabled: !!initial,
        input: JSON.stringify(initial?.input ?? { nama: '', apa: '', siapa: '' }, null, 2),
        output: JSON.stringify(initial?.output ?? [{ nama: '', jawapan: '' }], null, 2),
        invalid: false,
      }),
    [initial],
  );
  const [draft, setDraft] = useAtom(state);
  const update = (next: typeof draft) => {
    let contract: Contract | undefined;
    let valid = true;
    if (next.enabled) {
      try {
        const parsed = apiServiceContractSchema.safeParse({
          input: JSON.parse(next.input),
          output: JSON.parse(next.output),
        });
        if (parsed.success) contract = parsed.data;
        else valid = false;
      } catch {
        valid = false;
      }
    }
    setDraft({ ...next, invalid: !valid });
    validity(valid);
    if (valid) change(contract);
  };
  return (
    <section className="border-border-light space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="service-json-contract">{localize('com_ai_service_contract')}</Label>
        <Switch
          id="service-json-contract"
          aria-label={localize('com_ai_service_contract')}
          checked={draft.enabled}
          onCheckedChange={(enabled) => update({ ...draft, enabled })}
        />
      </div>
      <p className="text-text-secondary text-sm">{localize('com_ai_service_contract_help')}</p>
      {draft.enabled && (
        <div className="grid gap-4 lg:grid-cols-2">
          {(['input', 'output'] as const).map((field) => (
            <div key={field} className="min-w-0 space-y-2">
              <Label htmlFor={`service-json-${field}`}>
                {localize(
                  field === 'input' ? 'com_ai_service_input_json' : 'com_ai_service_output_json',
                )}
              </Label>
              <Textarea
                id={`service-json-${field}`}
                rows={9}
                spellCheck={false}
                aria-invalid={draft.invalid}
                value={draft[field]}
                onChange={(event) => update({ ...draft, [field]: event.target.value })}
              />
            </div>
          ))}
          {draft.invalid && (
            <p role="alert" className="text-text-destructive text-sm lg:col-span-2">
              {localize('com_ai_service_contract_invalid')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
