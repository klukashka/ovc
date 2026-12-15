import { ProgramVideo } from './ProgramVideo.tsx';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { myTutorsTextLoaders } from '../tutors/texts.ts';
import { builderTextLoaders } from '../builder/texts.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { quietButtonClass } from '../../components/ui/Form.tsx';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from '../../components/ui/icons.tsx';
import { apiErrorFrom, useApiClient, type ApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { MaterialPicker } from '../builder/MaterialPicker.tsx';

type Item = components['schemas']['ProgramMaterialItem'];
interface Location {
  program: string;
  lesson: string;
}
interface Editor {
  scope: 'groups' | 'students';
  id: string;
  version: number;
  refresh: () => Promise<unknown>;
}
const content = '/api/v1/program-materials/{program}/{lesson}/{material}';
const list = '/api/v1/program-materials/{program}/{lesson}';
const supportedFormats = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.presentation',
  'video/mp4',
];
const chunkSize = 1024 * 1024;

async function original(api: ApiClient, location: Location, item: Item, signal: AbortSignal): Promise<Blob> {
  const parts: Blob[] = [];
  for (let start = 0; start < item.size_bytes; start += chunkSize) {
    const end = Math.min(start + chunkSize, item.size_bytes) - 1;
    const { data, response } = await api.GET(content, {
      params: { path: { ...location, material: item.id }, header: { Range: `bytes=${String(start)}-${String(end)}` } },
      parseAs: 'blob',
      signal,
    });
    if (
      response.status !== 206 ||
      response.headers.get('Content-Range') !== `bytes ${String(start)}-${String(end)}/${String(item.size_bytes)}` ||
      data?.size !== end - start + 1
    )
      throw new Error('Incomplete material');
    parts.push(data);
  }
  return new Blob(parts, { type: item.media_type });
}

async function previewPage(
  api: ApiClient,
  location: Location,
  material: string,
  page: number,
  signal: AbortSignal,
): Promise<{ data: Blob; response: Response }> {
  const expiresAt = Date.now() + 6 * 60_000;
  for (;;) {
    signal.throwIfAborted();
    const { data, response } = await api.GET(content, {
      params: { path: { ...location, material }, query: { page } },
      parseAs: 'blob',
      signal,
    });
    if (response.status === 200 && data) return { data, response };
    if (response.status !== 202 || Date.now() >= expiresAt) throw new Error('Preview unavailable');
    await new Promise<void>((resolve, reject) => {
      function cancel(): void {
        window.clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      }
      const timer = window.setTimeout(() => {
        signal.removeEventListener('abort', cancel);
        resolve();
      }, 1000);
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();
    });
  }
}

function Viewer({
  item,
  location,
  positionRef,
}: {
  item: Item;
  location: Location;
  positionRef: { current: number };
}): ReactElement {
  const api = useApiClient();
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const canvas = useRef<HTMLCanvasElement>(null);
  const isVideo = item.media_type === 'video/mp4';
  const { program, lesson } = location;
  useEffect(() => {
    const abort = new AbortController();
    let objectUrl = '';
    async function open(): Promise<void> {
      if (isVideo) {
        const blob = await original(api, { program, lesson }, item, abort.signal);
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } else {
        const { data, response } = await previewPage(api, { program, lesson }, item.id, page, abort.signal);
        const bitmap = await createImageBitmap(data);
        try {
          if (abort.signal.aborted) return;
          const target = canvas.current;
          const drawing = target?.getContext('2d');
          if (!target || !drawing) throw new Error('Canvas unavailable');
          target.width = bitmap.width;
          target.height = bitmap.height;
          drawing.drawImage(bitmap, 0, 0);
          setPages(Number(response.headers.get('X-Page-Count')));
        } finally {
          bitmap.close();
        }
      }
      setStatus('ready');
    }
    void open().catch(() => {
      if (!abort.signal.aborted) setStatus('error');
    });
    return (): void => {
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, program, lesson, item, isVideo, page]);
  return (
    <div className="grid gap-2">
      {status !== 'ready' && (
        <p role="status">
          {t(
            status === 'loading'
              ? 'myTutors.lessonMaterials.loadingMaterial'
              : 'myTutors.lessonMaterials.materialError',
          )}
        </p>
      )}
      {isVideo ? (
        url && (
          <ProgramVideo
            url={url}
            positionRef={positionRef}
            onError={() => {
              setStatus('error');
            }}
          />
        )
      ) : (
        <>
          <canvas hidden={status !== 'ready'} className="h-auto max-w-full" ref={canvas} aria-label={item.title} />
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                className={quietButtonClass}
                disabled={page === 1}
                aria-label={t('myTutors.lessonMaterials.prevPage')}
                onClick={() => {
                  setStatus('loading');
                  setPage(page - 1);
                }}
              >
                <ChevronLeftIcon />
              </button>
              <span>
                {page} / {pages}
              </span>
              <button
                type="button"
                className={quietButtonClass}
                disabled={page === pages}
                aria-label={t('myTutors.lessonMaterials.nextPage')}
                onClick={() => {
                  setStatus('loading');
                  setPage(page + 1);
                }}
              >
                <ChevronRightIcon />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MaterialRow({
  item,
  location,
  detach,
}: {
  item: Item;
  location: Location;
  detach?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const id = useId();
  const [open, setOpen] = useState(false);
  const position = useRef(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(
    () => (): void => {
      abort.current?.abort();
    },
    [],
  );
  const download = useMutation({
    mutationFn: async () => {
      abort.current = new AbortController();
      const blob = await original(api, location, item, abort.current.signal);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.filename;
      a.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    },
  });
  const label = t('myTutors.lessonMaterials.downloadMaterial', { name: item.filename });
  return (
    <li className="grid gap-2 rounded-md border border-border p-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {item.title}
            <small className="block text-text-muted">{item.filename}</small>
          </span>
        </button>
        <button
          type="button"
          className={quietButtonClass}
          title={label}
          aria-label={label}
          disabled={download.isPending}
          onClick={() => {
            download.mutate();
          }}
        >
          <DownloadIcon />
        </button>
        {detach && (
          <button type="button" className={quietButtonClass} onClick={detach}>
            {t('myTutors.lessonMaterials.detach')}
          </button>
        )}
      </div>
      {download.isError && <p role="alert">{t('myTutors.lessonMaterials.downloadError')}</p>}
      <div id={id} hidden={!open}>
        {open && <Viewer location={location} item={item} positionRef={position} />}
      </div>
    </li>
  );
}

export function ProgramMaterials({
  program,
  lesson,
  editor,
}: {
  program: string;
  lesson: string;
  editor?: Editor;
}): ReactElement | null {
  const api = useApiClient();
  const { t } = useTranslation();
  const texts = useFeatureTexts('myTutors', myTutorsTextLoaders);
  const [picker, setPicker] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const location = { program, lesson };
  const query = useQuery({
    queryKey: ['program-materials', program, lesson, editor?.version],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET(list, { params: { path: location }, signal });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.items;
    },
  });
  const edit = useMutation({
    mutationFn: async ({ material, attached }: { material: string; attached: boolean }) => {
      if (!editor) return;
      const { response, error } = await api.PUT('/api/v1/programs/{scope}/{id}/lessons/{lesson_id}/materials', {
        params: { path: { scope: editor.scope, id: editor.id, lesson_id: lesson } },
        body: { material_id: material, attached, version: editor.version },
      });
      if (!response.ok) throw apiErrorFrom(response.status, error);
    },
    onSettled: async () => {
      await editor?.refresh();
      await query.refetch();
    },
  });
  if (!texts.ready) return null;
  if (!editor && !query.isError && !query.data?.length) return null;
  return (
    <section className="grid gap-2">
      <h3 className="text-heading">{t('myTutors.lessonMaterials.materials')}</h3>
      {query.isError && <p role="alert">{t('myTutors.lessonMaterials.materialError')}</p>}
      <ul className="grid gap-2">
        {query.data?.map((item) => (
          <MaterialRow
            key={item.id}
            location={location}
            item={item}
            detach={
              editor && !edit.isPending
                ? (): void => {
                    edit.mutate({ material: item.id, attached: false });
                  }
                : undefined
            }
          />
        ))}
      </ul>
      {editor && (
        <>
          <button
            type="button"
            ref={trigger}
            className={quietButtonClass + ' justify-self-start'}
            disabled={edit.isPending}
            onClick={() => {
              setPicker(true);
            }}
          >
            {t('myTutors.lessonMaterials.attachMaterial')}
          </button>
          {picker && (
            <ProgramMaterialPicker
              open
              returnFocus={trigger}
              onClose={() => {
                setPicker(false);
              }}
              onChoose={(choice) => {
                setPicker(false);
                edit.mutate({ material: choice.materialId, attached: true });
              }}
            />
          )}
          {edit.isError && <p role="alert">{t('myTutors.lessonMaterials.materialEditError')}</p>}
        </>
      )}
    </section>
  );
}

function ProgramMaterialPicker(props: React.ComponentProps<typeof MaterialPicker>): ReactElement | null {
  const texts = useFeatureTexts('builder', builderTextLoaders);
  return texts.ready ? <MaterialPicker {...props} mediaTypes={supportedFormats} /> : null;
}
