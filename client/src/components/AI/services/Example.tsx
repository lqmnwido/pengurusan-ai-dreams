import { Link } from 'react-router-dom';
import { Button } from '@librechat/client';
import { getApiServiceDisplayPath } from 'librechat-data-provider';
import type { ApiServiceDraft } from 'librechat-data-provider';
import { useLocalize } from '~/hooks';
import Copy from '../workspace/Copy';
import { endpoint } from './paths';

const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
export default function RequestExample({ target }: { target: ApiServiceDraft }) {
  const localize = useLocalize();
  const url = endpoint(target.slug);
  const path = getApiServiceDisplayPath(target.slug);
  const auth = '-H "Authorization: Bearer $AGENT_API_KEY"';
  const input = target.contract?.input;
  let command: string;
  if (input && target.method === 'GET') {
    const query = Object.entries(input)
      .map(([key, value]) => `--data-urlencode ${quote(key + '=' + String(value))}`)
      .join(' ');
    command = `curl --get ${quote(url)} ${auth} ${query}`;
  } else if (input) {
    command = `curl ${quote(url)} ${auth} -H 'Content-Type: application/json' --data ${quote(JSON.stringify(input))}`;
  } else if (target.method === 'GET') {
    command = `curl --get ${quote(url)} ${auth} --data-urlencode 'input=Hello'`;
  } else {
    command = `curl ${quote(url)} ${auth} -H 'Content-Type: application/json' --data '{"messages":[{"role":"user","content":"Hello"}]}'`;
  }
  const update = { revision: 1, input, output: target.contract?.output };
  const operations = [
    { method: 'POST', suffix: '', description: 'com_ai_service_create_result', command },
    {
      method: 'GET',
      suffix: '',
      description: 'com_ai_service_list_results',
      command: `curl ${quote(url)} ${auth}`,
    },
    {
      method: 'GET',
      suffix: '{id}',
      description: 'com_ai_service_read_result',
      command: `curl ${quote(url + '{id}')} ${auth}`,
    },
    {
      method: 'PUT',
      suffix: '{id}',
      description: 'com_ai_service_update_result',
      command: `curl -X PUT ${quote(url + '{id}')} ${auth} -H 'Content-Type: application/json' --data ${quote(JSON.stringify(update))}`,
    },
    {
      method: 'DELETE',
      suffix: '{id}?revision={revision}',
      description: 'com_ai_service_delete_result',
      command: `curl -X DELETE ${quote(url + '{id}?revision={revision}')} ${auth}`,
    },
  ] as const;
  const response = target.crud
    ? {
        id: '{id}',
        revision: 1,
        input,
        output: target.contract?.output,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }
    : target.contract?.output;
  return (
    <details className="border-border-light rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{localize('com_ai_service_example')}</summary>
      <p className="text-text-secondary my-3">{localize('com_ai_service_auth')}</p>
      {target.crud ? (
        <div className="space-y-3">
          <p className="text-text-secondary">{localize('com_ai_service_crud_examples')}</p>
          {operations.map((operation) => (
            <details
              key={operation.method + operation.suffix}
              className="border-border-light rounded-lg border p-3"
            >
              <summary className="cursor-pointer break-all">
                <span className="font-semibold">{operation.method}</span> {path}
                {operation.suffix} · {localize(operation.description)}
              </summary>
              <pre className="bg-surface-secondary my-3 overflow-x-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap">
                <code>{operation.command}</code>
              </pre>
              <Copy text={operation.command} />
            </details>
          ))}
        </div>
      ) : (
        <>
          <pre className="bg-surface-secondary overflow-x-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap">
            <code>{command}</code>
          </pre>
          <Copy text={command} />
        </>
      )}
      <Button asChild size="sm" variant="ghost">
        <Link to="/ai/access/credentials">{localize('com_ai_credentials')}</Link>
      </Button>
      {target.contract && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <p className="font-medium">{localize('com_ai_service_input_json')}</p>
            <pre className="bg-surface-secondary overflow-x-auto rounded-md p-3 text-xs">
              <code>{JSON.stringify(input, null, 2)}</code>
            </pre>
            <Copy text={JSON.stringify(input, null, 2)} />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="font-medium">
              {localize(
                target.crud ? 'com_ai_service_result_response' : 'com_ai_service_output_json',
              )}
            </p>
            <pre className="bg-surface-secondary overflow-x-auto rounded-md p-3 text-xs">
              <code>{JSON.stringify(response, null, 2)}</code>
            </pre>
            <Copy text={JSON.stringify(response, null, 2)} />
          </div>
        </div>
      )}
    </details>
  );
}
