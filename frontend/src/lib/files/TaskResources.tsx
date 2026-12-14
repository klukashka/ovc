import { type ReactElement, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { backButtonClass } from '../../components/ui/BackButton.tsx';
import { DownloadIcon } from '../../components/ui/icons.tsx';
import { quietButtonClass } from '../../components/ui/Form.tsx';
import { Tooltip } from '../../components/ui/Tooltip.tsx';
import { useApiClient } from '../api/client.ts';
import { loadResource, resourceRequest, type TaskResource } from './resource.ts';

function Recording({
  source,
  name,
  focus,
}: {
  readonly focus: boolean;
  readonly source: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const [unsupported, setUnsupported] = useState(false);
  useEffect(() => {
    const player = document.createElement('audio');
    player.controls = true;
    player.className = 'max-w-full';
    player.setAttribute('aria-label', name);
    player.onerror = (): void => {
      setUnsupported(true);
    };
    player.src = source;
    container.current?.append(player);
    if (focus && document.activeElement === document.body) player.focus();
    return (): void => {
      player.onerror = null;
      player.pause();
      player.removeAttribute('src');
      player.load();
      player.remove();
    };
  }, [focus, name, source]);
  return (
    <>
      <div ref={container} className="min-w-0" />
      {unsupported ? <p role="status">{t('taskResource.unsupported')}</p> : null}
    </>
  );
}

function ResourceEntry({ file }: { readonly file: TaskResource }): ReactElement {
  const client = useApiClient();
  const { t } = useTranslation();
  const active = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  const trigger = useRef<HTMLButtonElement>(null);
  const [audio, setAudio] = useState<{ source: string; focus: boolean } | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'failed'>('idle');
  useEffect(() => {
    const owned = urls.current;
    return (): void => {
      active.current?.abort();
      for (const url of owned) URL.revokeObjectURL(url);
      owned.clear();
    };
  }, [client]);
  async function obtain(play: boolean): Promise<void> {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus('busy');
    try {
      const blob = await loadResource(client, file, controller.signal);
      controller.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      const owned = urls.current;
      owned.add(url);
      if (play) {
        setAudio({ source: url, focus: trigger.current === document.activeElement });
      } else {
        const link = document.createElement('a');
        link.download = file.filename;
        link.href = url;
        link.rel = 'noopener noreferrer';
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => {
          if (owned.delete(url)) URL.revokeObjectURL(url);
        }, 1000);
      }
      setStatus('idle');
    } catch {
      if (!controller.signal.aborted) setStatus('failed');
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  const busy = status === 'busy';
  const label = t('taskResource.download', { filename: file.filename });
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Tooltip text={label}>
        <button
          type="button"
          aria-label={label}
          className={backButtonClass}
          aria-disabled={busy}
          onClick={() => {
            void obtain(false);
          }}
        >
          <DownloadIcon size={20} />
        </button>
      </Tooltip>
      <bdi className="min-w-0 break-words">{file.filename}</bdi>
      {file.media_type.startsWith('audio/') && audio === null ? (
        <button
          type="button"
          className={quietButtonClass}
          ref={trigger}
          aria-disabled={busy}
          onClick={() => {
            void obtain(true);
          }}
        >
          {t('taskResource.listen')}
        </button>
      ) : null}
      {audio !== null ? <Recording source={audio.source} focus={audio.focus} name={file.filename} /> : null}
      {busy ? <span role="status">{t('taskResource.loading')}</span> : null}
      {status === 'failed' ? <p role="alert">{t('taskResource.failed')}</p> : null}
    </div>
  );
}

export function TaskResources({ resources }: { readonly resources: readonly TaskResource[] }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {resources.map((file) => (
        <ResourceEntry key={resourceRequest(file.url)?.id ?? file.filename} file={file} />
      ))}
    </div>
  );
}
