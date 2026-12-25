import { useEffect, useId, useRef, useState, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { quietButtonClass, retryAfterSeconds } from '../../../components/ui/Form.tsx';
import { refusalText } from '../../../components/ui/Refusal.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../../lib/api/client.ts';
import { useSession } from '../../../lib/api/session.ts';

const types = ['image/jpeg', 'image/png', 'image/webp'];

interface ReceiptLabels {
  readonly file: string;
  readonly remove: string;
  readonly size: string;
  readonly type: string;
  readonly limit: string;
}

interface Receipt {
  readonly name: string | undefined;
  readonly labels: ReceiptLabels;
  readonly problem: string | undefined;
  readonly progress: number | undefined;
  readonly choose: (file?: File) => void;
  readonly wait: () => Promise<string | null | undefined>;
  readonly error: RefObject<HTMLParagraphElement | null>;
}

export function useReceipt(
  relationshipId: string | null,
  labels: ReceiptLabels,
  initialName?: string,
  initialUpload?: string | null,
): Receipt {
  const { t } = useTranslation();
  const client = useApiClient();
  const session = useSession();
  const [name, setName] = useState(initialName);
  const [progress, setProgress] = useState<number>();
  const [problem, setProblem] = useState<string>();
  const error = useRef<HTMLParagraphElement>(null);
  const upload = useRef<Promise<string | null> | string | undefined>(initialUpload ?? undefined);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => (): void => controller.current?.abort(), []);
  useEffect(() => {
    if (problem !== undefined) error.current?.focus();
  }, [problem, name]);

  async function send(file: File, signal: AbortSignal): Promise<string | null> {
    function refuse(message: string): null {
      if (!signal.aborted) setProblem(message);
      return null;
    }
    if (!types.includes(file.type)) return refuse(labels.type);
    if (file.size > 5_000_000) return refuse(labels.size);
    const body = new FormData();
    body.append('file', file);
    setProgress(0);
    try {
      const {
        data,
        error: failure,
        response,
      } = await client.POST('/api/v1/uploads', {
        params: {
          query: {
            context: 'receipt',
            ...(relationshipId === null ? {} : { scope: 'relationship:' + relationshipId }),
          },
        },
        signal,
        body: { file: '' },
        bodySerializer: () => null,
        fetch: (request) =>
          session.authorizedUpload(request, {
            body,
            progress: (loaded, total) => {
              if (!signal.aborted) setProgress(Math.min(1, loaded / Math.max(1, total ?? file.size)));
            },
          }),
      });
      if (data !== undefined) return data.id;
      if (response.status === 413) return refuse(labels.size);
      if (response.status === 415) return refuse(labels.type);
      const delay = retryAfterSeconds(response);
      if (response.status === 429) return refuse(labels.limit);
      return refuse(refusalText(t, apiErrorFrom(response.status, failure), delay, undefined));
    } catch (thrown) {
      return refuse(refusalText(t, asApiError(thrown), null, undefined));
    } finally {
      if (!signal.aborted) setProgress(undefined);
    }
  }

  function choose(file?: File): void {
    controller.current?.abort();
    setProgress(undefined);
    setName(file?.name);
    setProblem(undefined);
    controller.current = file === undefined ? null : new AbortController();
    upload.current =
      file === undefined || controller.current === null ? undefined : send(file, controller.current.signal);
  }

  async function wait(): Promise<string | null | undefined> {
    const result = await upload.current;
    if (controller.current?.signal.aborted === true) return null;
    if (result === null) error.current?.focus();
    return result;
  }

  return { name, labels, problem, progress, choose, wait, error };
}

export function ReceiptFilename({ name }: { readonly name: string }): ReactElement {
  return (
    <bdi dir="auto" className="min-w-0 wrap-anywhere">
      {name}
    </bdi>
  );
}

export function ReceiptField({ receipt }: { readonly receipt: Receipt }): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { name, labels, problem, progress, choose, error } = receipt;
  return (
    <div className="grid min-w-0 gap-1">
      <label className="text-label" htmlFor={id}>
        {labels.file}
      </label>
      <div className={quietButtonClass + ' relative w-fit focus-within:outline-2 focus-within:outline-accent'}>
        <span aria-hidden="true">{t('pickFile')}</span>
        <input
          type="file"
          className="absolute inset-0 size-full min-w-0 cursor-pointer opacity-0"
          ref={input}
          id={id}
          accept={types.join(',')}
          aria-invalid={problem !== undefined}
          aria-describedby={problem === undefined ? undefined : id + '-error'}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file !== undefined) {
              choose(file);
              event.currentTarget.value = '';
            }
          }}
        />
      </div>
      {name === undefined ? null : (
        <div className="flex items-center justify-between gap-2">
          <ReceiptFilename name={name} />
          <button
            className={quietButtonClass}
            type="button"
            onClick={() => {
              choose();
              input.current?.focus();
            }}
          >
            {labels.remove}
          </button>
        </div>
      )}
      {progress === undefined ? null : (
        <progress aria-label={labels.file} className="w-full" value={progress} max={1} />
      )}
      {problem === undefined ? null : (
        <p tabIndex={-1} role="alert" ref={error} id={id + '-error'} className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
