import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { Fragment, type ReactElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { BackButton } from '../../components/ui/BackButton.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { CrossIcon } from '../../components/ui/icons.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  dangerFilledButtonClass,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { type FieldProblem, ErrorSummary, useFieldProblems } from '../../components/ui/FormProblems.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { NotFoundContent } from '../../routes/NotFoundPage.tsx';
import type { StudentAssignment } from '../assignment/studentView.ts';
import { assignmentTextLoaders } from '../assignment/texts.ts';
import { AddBlockChoices } from '../builder/AddBlockChoices.tsx';
import { dropPlaceholderClass, useReorderDrag } from '../../components/ui/reorderDrag.ts';
import { type BlockActions, BlockCard } from '../builder/BlockCard.tsx';
import {
  type Block,
  type NewBlockType,
  blockInput,
  cutToCodePoints,
  duplicateBlock,
  isQuestion,
  limits,
  moveBlock,
  newBlock,
  newMaterialBlock,
  parseBlock,
  placeBlock,
} from '../builder/blocks.ts';
import {
  type DisplayEntries,
  type PictureUpload,
  displayEntries,
  earliestExpiry,
  noDisplayEntries,
  problemsByBlock,
} from '../builder/display.ts';
import { focusId } from '../builder/fields.tsx';
import { FolderBack } from '../builder/FolderBack.tsx';
import { type ChosenMaterial, MaterialPicker } from '../builder/MaterialPicker.tsx';
import { PreviewDialog } from '../builder/PreviewDialog.tsx';
import { builderTextLoaders } from '../builder/texts.ts';
import { libraryFolderOf, libraryListsKey, openedFromLibrary } from '../library/api.ts';
import { LibraryUpload } from '../library/upload.ts';
import {
  type BankNode,
  type BankRefusal,
  type OwnTask,
  type SaveAnswer,
  type TaskDraft,
  bankAddress,
  bankNodesKey,
  createOwnTask,
  fetchNodes,
  fetchOwnTask,
  ownTaskAddress,
  ownTaskKey,
  saveOwnTask,
} from './api.ts';
import { ConfirmBankPrompt } from './ConfirmBankPrompt.tsx';
import { type Place, type PlaceField, choose, emptyPlace } from './nodes.ts';
import { PlaceFields, type PlaceProblems, placeFieldId } from './PlaceFields.tsx';
import { bankRefusalText } from './refusals.ts';
import { bankTextLoaders } from './texts.ts';
import { ownStudentBlocks } from './taskView.ts';

const bankBlockLimit = 10;
const expiryMarginMilliseconds = 30_000;
const minimumRefetchMilliseconds = 5_000;

type FormField = 'title' | 'subjectId' | 'sectionId' | 'topicId' | 'blocks';

const formFields: readonly FormField[] = ['title', 'subjectId', 'sectionId', 'topicId', 'blocks'];

function isFormField(field: string): field is FormField {
  return formFields.some((entry) => entry === field);
}

const serverFields: Readonly<Record<string, FormField>> = {
  title: 'title',
  subject_id: 'subjectId',
  section_id: 'sectionId',
  topic_id: 'topicId',
  blocks: 'blocks',
};

type PickerTarget =
  { readonly kind: 'insert'; readonly at: number } | { readonly kind: 'replace'; readonly blockId: string };

function placeOf(task: OwnTask | null): Place {
  if (task === null) {
    return emptyPlace;
  }
  return {
    subjectId: task.subject.id,
    examId: task.exam?.id ?? null,
    sectionId: task.section.id,
    topicId: task.topic.id,
    part: task.part,
    line: task.line,
  };
}

function matchesCreation(task: OwnTask, draft: TaskDraft): boolean {
  const stored = {
    title: task.title,
    folderId: task.folder_id ?? null,
    place: placeOf(task),
    blocks: task.blocks.map((block) => blockInput(parseBlock(block))),
  };
  return hashKey([stored]) === hashKey([draft]);
}

function clientMessage(t: TFunction, field: FormField): string {
  switch (field) {
    case 'title':
      return t('bank.editor.blankTitle');
    case 'subjectId':
      return t('bank.editor.chooseSubject');
    case 'sectionId':
      return t('bank.editor.chooseSection');
    case 'topicId':
      return t('bank.editor.chooseTopic');
    case 'blocks':
      return t('bank.editor.noBlocks');
  }
}

function missingFields(title: string, place: Place, blocks: readonly Block[]): readonly FormField[] {
  const missing: Record<FormField, boolean> = {
    title: title.trim() === '',
    subjectId: place.subjectId === null,
    sectionId: place.sectionId === null,
    topicId: place.topicId === null,
    blocks: blocks.length === 0,
  };
  return formFields.filter((field) => missing[field]);
}

function saveRefusalText(t: TFunction, refusal: BankRefusal): string {
  if (refusal.error.status === 413) {
    return t('bank.editor.tooLarge');
  }
  if (
    refusal.error.status === 422 &&
    refusal.error.fields.some((field) => field.field === 'body' && field.code === 'too_many')
  ) {
    return t('bank.editor.storageLimit');
  }
  return bankRefusalText(t, refusal);
}

function serverProblems(t: TFunction, refusal: BankRefusal): readonly FieldProblem[] {
  if (refusal.error.status !== 422) {
    return [];
  }
  return refusal.error.fields.flatMap((problem) => {
    const field = serverFields[problem.field];
    return field === undefined ? [] : [{ field, message: clientMessage(t, field), source: 'server' as const }];
  });
}

function ConflictNotice({ onReload }: { readonly onReload: () => Promise<boolean> }): ReactElement {
  const { t } = useTranslation();
  const notice = useRef<HTMLParagraphElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    queueMicrotask(() => {
      notice.current?.focus();
    });
  }, []);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-warning p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p ref={notice} role="status" tabIndex={-1} className="text-strong outline-none">
          {t('bank.editor.conflict')}
        </p>
        <ActionButton
          busy={busy}
          onClick={() => {
            setBusy(true);
            void onReload().then((reloaded) => {
              setBusy(false);
              if (!reloaded) {
                setFailed((count) => count + 1);
              }
            });
          }}
          className={primaryButtonClass}
        >
          {t('bank.editor.reload')}
        </ActionButton>
      </div>
      {failed === 0 ? null : <FormAlert key={failed}>{t('bank.editor.reloadFailed')}</FormAlert>}
    </div>
  );
}

function useFocusRequests(): (id: string) => void {
  const pending = useRef<string | null>(null);
  const [, setRequested] = useState(0);
  useEffect(() => {
    const target = pending.current;
    if (target === null) {
      return;
    }
    const element = document.getElementById(target);
    if (element !== null) {
      pending.current = null;
      element.focus();
    }
  });
  return (id: string): void => {
    pending.current = id;
    setRequested((value) => value + 1);
  };
}

type SaveIntent = 'save' | 'preview';
type CreationOutcome = SaveIntent | 'conflict';
type OnCreated = (id: string, intent: CreationOutcome) => void;

function Editor({
  initial,
  nodes,
  onCreated,
  onReload,
}: {
  readonly initial: OwnTask | null;
  readonly nodes: readonly BankNode[];
  readonly onCreated: OnCreated;
  readonly onReload: () => Promise<boolean>;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const session = useSession();
  const scheduler = useScheduler();
  const queryClient = useQueryClient();
  const prefix = useId();
  const titleId = `${prefix}-title`;
  const addBlockId = `${prefix}-add-block`;
  const focus = useFocusRequests();
  const fieldProblems = useFieldProblems();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [place, setPlace] = useState<Place>(() => placeOf(initial));
  const [insertSlot, setInsertSlot] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<readonly Block[]>(() => (initial?.blocks ?? []).map(parseBlock));
  const savedQuery = useQuery({
    queryKey: ownTaskKey(initial?.id ?? 'new'),
    queryFn: ({ signal }) => fetchOwnTask(client, initial?.id ?? '', signal),
    enabled: initial !== null,
    retry: false,
  });
  const saved = initial === null ? null : (savedQuery.data ?? initial);
  const [version, setVersion] = useState(initial?.version ?? 0);
  const [picked, setPicked] = useState<DisplayEntries>(noDisplayEntries);
  const display = useMemo(() => displayEntries(saved ?? { blocks: [] }, picked), [saved, picked]);
  const blockProblems = useMemo(() => problemsByBlock(saved ?? { problems: [] }), [saved]);
  const [revealed, setRevealed] = useState(false);
  const [uploads, setUploads] = useState<readonly PictureUpload[]>([]);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [preview, setPreview] = useState<StudentAssignment | null>(null);
  const [busy, setBusy] = useState<SaveIntent | null>(null);
  const [conflict, setConflict] = useState(false);
  const [alert, setAlert] = useState<{ readonly attempt: number; readonly message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const revision = useRef(0);
  const created = useRef(false);
  const [creationKey] = useState(() => crypto.randomUUID());
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const pickerOpener = useRef<HTMLElement | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const {
    listRef,
    placeholderRef,
    startDrag: startItemDrag,
  } = useReorderDrag({
    enabled: true,
    itemKeys: blocks.map((block) => block.id),
    onMove: (from, to) => {
      changeBlocks((current) => placeBlock(current, from, to));
    },
  });
  const failedAddresses = useRef(new Set<string>());
  const blocksValue = useRef(blocks);
  const uploadsValue = useRef(uploads);
  const deleteHeadingId = `${prefix}-delete-heading`;
  const deleteTextId = `${prefix}-delete-text`;
  const savedId = saved?.id ?? null;

  useEffect(() => {
    uploadsValue.current = uploads;
  }, [uploads]);

  useEffect(
    () => (): void => {
      for (const entry of uploadsValue.current) {
        entry.upload.cancel();
      }
    },
    [],
  );

  useEffect(() => {
    const expiry = earliestExpiry(display);
    if (expiry === null || savedId === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefetchMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, () => {
      void queryClient.invalidateQueries({ queryKey: ownTaskKey(savedId) });
    });
  }, [display, scheduler, queryClient, savedId]);

  function addressFailed(url: string): void {
    if (failedAddresses.current.has(url) || savedId === null) {
      return;
    }
    failedAddresses.current.add(url);
    void queryClient.invalidateQueries({ queryKey: ownTaskKey(savedId) });
  }

  function changeBlocks(change: (current: readonly Block[]) => readonly Block[]): void {
    revision.current += 1;
    const next = change(blocksValue.current);
    blocksValue.current = next;
    setBlocks(next);
    setNotice(null);
    fieldProblems.edited('blocks', next.length === 0 ? clientMessage(t, 'blocks') : undefined);
  }

  function changeTitle(value: string): void {
    revision.current += 1;
    const next = cutToCodePoints(value, limits.title);
    setTitle(next);
    setNotice(null);
    fieldProblems.edited('title', next.trim() === '' ? clientMessage(t, 'title') : undefined);
  }

  function changePlace(field: PlaceField, value: string | null): void {
    revision.current += 1;
    const next = choose(place, field, value);
    setPlace(next);
    setNotice(null);
    for (const entry of ['subjectId', 'sectionId', 'topicId'] as const) {
      fieldProblems.edited(entry, next[entry] === null ? clientMessage(t, entry) : undefined);
    }
  }

  function insertAt(index: number, block: Block): void {
    changeBlocks((current) => [...current.slice(0, index), block, ...current.slice(index)]);
    focus(focusId(prefix, block.id, 'first'));
  }

  function addBlock(
    type: NewBlockType | 'material',
    opener: HTMLElement | null,
    at = blocksValue.current.length,
  ): void {
    if (blocksValue.current.length >= bankBlockLimit) {
      return;
    }
    if (type === 'material') {
      pickerOpener.current = opener;
      setPicker({ kind: 'insert', at });
      return;
    }
    insertAt(
      at,
      newBlock(type, () => crypto.randomUUID()),
    );
  }

  function chooseMaterial(material: ChosenMaterial): void {
    const target = picker;
    setPicker(null);
    if (target === null) {
      return;
    }
    setPicked((previous) => ({
      ...previous,
      materials: new Map(previous.materials).set(material.materialId, {
        attachmentId: material.attachmentId,
        title: material.title,
        filename: material.filename,
        deleted: false,
        url: null,
        expiresAt: null,
      }),
    }));
    if (target.kind === 'insert') {
      insertAt(
        target.at,
        newMaterialBlock(material.materialId, () => crypto.randomUUID()),
      );
      return;
    }
    changeBlocks((current) =>
      current.map((block) =>
        block.id === target.blockId && block.type === 'material'
          ? { ...block, materialId: material.materialId }
          : block,
      ),
    );
  }

  function closePicker(): void {
    const target = picker;
    setPicker(null);
    if (target?.kind === 'insert') {
      if (pickerOpener.current?.isConnected === true) {
        pickerOpener.current.focus();
      } else {
        focus(addBlockId);
      }
    }
  }

  function dropUploads(matches: (entry: PictureUpload) => boolean): void {
    for (const entry of uploadsValue.current.filter(matches)) {
      entry.upload.cancel();
    }
    setUploads((entries) => entries.filter((entry) => !matches(entry)));
  }

  function addPicture(blockId: string, file: File): void {
    revision.current += 1;
    setNotice(null);
    const upload = new LibraryUpload(client, session, file, 'prompt_image');
    const entry: PictureUpload = { key: crypto.randomUUID(), blockId, upload };
    setUploads((current) => [...current, entry]);
    const unsubscribe = upload.subscribe(() => {
      const state = upload.snapshot();
      if (state.kind !== 'uploaded') {
        return;
      }
      unsubscribe();
      setUploads((current) => current.filter((candidate) => candidate.key !== entry.key));
      setPicked((previous) => ({
        ...previous,
        images: new Map(previous.images).set(state.file.id, {
          filename: state.file.filename,
          width: null,
          height: null,
          url: null,
          expiresAt: null,
        }),
      }));
      changeBlocks((current) =>
        current.map((block) =>
          block.id === blockId && isQuestion(block) && block.imageIds.length < limits.images
            ? { ...block, imageIds: [...block.imageIds, state.file.id] }
            : block,
        ),
      );
    });
  }

  function blockActions(block: Block, index: number): BlockActions {
    return {
      change: (next): void => {
        changeBlocks((current) => current.map((entry) => (entry.id === block.id ? next : entry)));
      },
      move: (offset, button): void => {
        changeBlocks((current) =>
          moveBlock(
            current,
            current.findIndex((entry) => entry.id === block.id),
            offset,
          ),
        );
        focus(focusId(prefix, block.id, button));
      },
      duplicate: (): void => {
        if (blocksValue.current.length >= bankBlockLimit) {
          return;
        }
        const copy = duplicateBlock(block, () => crypto.randomUUID());
        changeBlocks((current) => {
          const position = current.findIndex((entry) => entry.id === block.id);
          return [...current.slice(0, position + 1), copy, ...current.slice(position + 1)];
        });
        focus(focusId(prefix, copy.id, 'first'));
      },
      remove: (): void => {
        deleteOpener.current = document.getElementById(focusId(prefix, block.id, 'actions'));
        setDeleteId(block.id);
      },
      chooseMaterial: (opener): void => {
        pickerOpener.current = opener;
        setPicker({ kind: 'replace', blockId: block.id });
      },
      addPicture: (file): void => {
        addPicture(block.id, file);
      },
      removePicture: (attachmentId): void => {
        changeBlocks((current) =>
          current.map((entry) =>
            entry.id === block.id && isQuestion(entry)
              ? { ...entry, imageIds: entry.imageIds.filter((id) => id !== attachmentId) }
              : entry,
          ),
        );
      },
      dismissUpload: (key): void => {
        dropUploads((entry) => entry.key === key);
        focus(focusId(prefix, block.id, 'add-picture'));
      },
      focus,
      startDrag: (event): void => {
        startItemDrag(event, index);
      },
    };
  }

  async function send(draft: TaskDraft): Promise<SaveAnswer> {
    if (saved === null) {
      return createOwnTask(client, draft, creationKey);
    }
    return saveOwnTask(client, saved.id, draft, version, crypto.randomUUID());
  }

  async function save(intent: SaveIntent): Promise<void> {
    if (busy !== null || conflict || (saved === null && created.current)) {
      return;
    }
    setAlert(null);
    setNotice(null);
    const missing = missingFields(title, place, blocks);
    const { subjectId, sectionId, topicId } = place;
    if (missing.length > 0 || subjectId === null || sectionId === null || topicId === null) {
      fieldProblems.refuse(missing.map((field) => ({ field, message: clientMessage(t, field), source: 'client' })));
      return;
    }
    fieldProblems.cleared();
    const sentRevision = revision.current;
    setBusy(intent);
    try {
      const draft: TaskDraft = {
        title,
        folderId: initial?.folder_id ?? null,
        place: { subjectId, sectionId, topicId, examId: place.examId, part: place.part, line: place.line },
        blocks: blocks.map(blockInput),
      };
      const answer = await send(draft);
      if (answer.kind === 'conflict') {
        setConflict(true);
        return;
      }
      if (answer.kind === 'refused') {
        const problems = serverProblems(t, answer.refusal);
        if (problems.length > 0) {
          fieldProblems.refuse(problems);
        } else {
          setAlert((previous) => ({
            attempt: (previous?.attempt ?? 0) + 1,
            message: saveRefusalText(t, answer.refusal),
          }));
        }
        return;
      }
      const task = answer.task;
      queryClient.setQueryData(ownTaskKey(task.id), task);
      void queryClient.invalidateQueries({ queryKey: libraryListsKey });
      if (saved === null && task.version !== 1) {
        created.current = true;
        setConflict(true);
        onCreated(task.id, 'conflict');
        return;
      }
      setVersion(task.version);
      const current =
        uploads.length === 0 && revision.current === sentRevision && (saved !== null || matchesCreation(task, draft));
      setRevealed(current);
      setNotice(current ? t('bank.editor.saved') : null);
      if (intent === 'preview') {
        setPreview({ title: task.title, blocks: ownStudentBlocks(task.blocks) });
      }
      if (saved === null) {
        created.current = true;
        onCreated(task.id, intent);
      }
    } finally {
      setBusy(null);
    }
  }

  const full = blocks.length >= bankBlockLimit;
  const sourceNames = initial?.source_names ?? [];
  const deleteIndex = blocks.findIndex((block) => block.id === deleteId);
  const deleteBlock = blocks[deleteIndex];
  const placeProblems: PlaceProblems = Object.fromEntries(
    (['subjectId', 'sectionId', 'topicId'] as const).flatMap((field) => {
      const message = fieldProblems.message(field);
      return message === undefined ? [] : [[field, message]];
    }),
  );
  const titleProblem = fieldProblems.message('title');
  const blocksProblem = fieldProblems.message('blocks');
  const summaryTargets: Record<FormField, string> = {
    title: titleId,
    subjectId: placeFieldId(prefix, 'subjectId'),
    sectionId: placeFieldId(prefix, 'sectionId'),
    topicId: placeFieldId(prefix, 'topicId'),
    blocks: addBlockId,
  };

  function removeBlock(): void {
    const current = blocksValue.current;
    const position = current.findIndex((block) => block.id === deleteId);
    setDeleteId(null);
    if (position === -1) {
      return;
    }
    const neighbour = current[position + 1] ?? current[position - 1];
    changeBlocks((entries) => entries.filter((entry) => entry.id !== deleteId));
    dropUploads((entry) => entry.blockId === deleteId);
    focus(neighbour === undefined ? addBlockId : focusId(prefix, neighbour.id, 'heading'));
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {sourceNames.length === 0 ? null : (
        <p className="text-small text-text-muted">{t('bank.editor.copyOf', { source: sourceNames.join(', ') })}</p>
      )}
      <ErrorSummary
        attempt={fieldProblems.attempt}
        problems={fieldProblems.listed(formFields).flatMap((problem) => {
          if (!isFormField(problem.field)) {
            return [];
          }
          const target = summaryTargets[problem.field];
          return [{ key: target, message: problem.message, target: () => document.getElementById(target) }];
        })}
      />
      {alert === null ? null : <FormAlert key={alert.attempt}>{alert.message}</FormAlert>}
      {conflict && initial !== null ? <ConflictNotice onReload={onReload} /> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={titleId} className="text-strong">
          {t('bank.editor.title')}
        </label>
        <input
          id={titleId}
          type="text"
          value={title}
          dir="auto"
          aria-invalid={titleProblem === undefined ? undefined : true}
          aria-describedby={titleProblem === undefined ? undefined : `${titleId}-problem`}
          onChange={(event) => {
            changeTitle(event.target.value);
          }}
          className={`${fieldClass} font-serif text-title`}
        />
        {titleProblem === undefined ? null : (
          <p id={`${titleId}-problem`} className="text-small text-danger">
            {titleProblem}
          </p>
        )}
      </div>
      <PlaceFields prefix={prefix} nodes={nodes} place={place} problems={placeProblems} onChange={changePlace} />
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-label={t('bank.editor.blocks')} className="flex min-w-0 flex-col gap-2">
          <div className="relative">
            <div ref={listRef} className="flex flex-col">
              {blocks.map((block, index) => (
                <Fragment key={block.id}>
                  <BlockCard
                    block={block}
                    context={{
                      prefix,
                      origin: window.location.origin,
                      index,
                      count: blocks.length,
                      problems: revealed ? (blockProblems.get(block.id) ?? []) : [],
                      materials: display.materials,
                      images: display.images,
                      resources: display.resources,
                      uploads: uploads.filter((entry) => entry.blockId === block.id),
                      canAddPictures: true,
                      full,
                      fullHint: t('bank.editor.blockLimit'),
                      addressFailed,
                    }}
                    actions={blockActions(block, index)}
                  />
                  {index < blocks.length - 1 ? (
                    <AddBlockChoices
                      controlId={`${prefix}-insert-${block.id}`}
                      after={index + 1}
                      expanded={insertSlot === block.id}
                      onExpand={(open) => {
                        setInsertSlot(open ? block.id : null);
                      }}
                      unavailable={full}
                      limitDescriptionId={full ? `${addBlockId}-full` : undefined}
                      onChoose={(type, opener) => {
                        addBlock(type, opener, index + 1);
                      }}
                    />
                  ) : null}
                </Fragment>
              ))}
            </div>
            <div ref={placeholderRef} hidden data-drop-placeholder="" className={dropPlaceholderClass} />
          </div>
        </section>
        <AddBlockChoices
          controlId={addBlockId}
          unavailable={full}
          capacity={{
            label: t('bank.editor.capacity', { count: blocks.length, limit: bankBlockLimit }),
            fullHint: full ? t('bank.editor.blockLimit') : null,
          }}
          expanded={insertSlot === 'end'}
          onExpand={(open) => {
            setInsertSlot(open ? 'end' : null);
          }}
          onChoose={addBlock}
        />
        {blocksProblem === undefined ? null : <p className="text-small text-danger">{blocksProblem}</p>}
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <LiveNotice message={notice} />
        <FormActions>
          <ActionButton
            ref={saveButton}
            busy={busy === 'save'}
            unavailable={conflict}
            onClick={() => {
              saveButton.current?.focus({ preventScroll: true });
              void save('save');
            }}
            className={primaryButtonClass}
          >
            {t('bank.editor.save')}
          </ActionButton>
          <ActionButton
            ref={previewButton}
            busy={busy === 'preview'}
            unavailable={conflict}
            onClick={() => {
              void save('preview');
            }}
            className={quietButtonClass}
          >
            {t('bank.editor.preview')}
          </ActionButton>
          <Link to={bankAddress('own')} className={actionClass}>
            <CrossIcon />
            {t('bank.editor.cancel')}
          </Link>
        </FormActions>
      </div>
      <ModalDialog
        open={deleteBlock !== undefined}
        busy={false}
        labelledBy={deleteHeadingId}
        describedBy={deleteTextId}
        returnFocus={deleteOpener}
        initialFocus={deleteCancel}
        onClose={() => {
          setDeleteId(null);
        }}
      >
        {deleteBlock === undefined ? null : (
          <div className="flex flex-col gap-4">
            <h2 id={deleteHeadingId} className="font-serif text-title">
              {t('bank.editor.deleteTitle', { position: deleteIndex + 1, type: t(`bank.types.${deleteBlock.type}`) })}
            </h2>
            <p id={deleteTextId}>{t('bank.editor.deleteBody')}</p>
            <FormActions>
              <ActionButton busy={false} onClick={removeBlock} className={dangerFilledButtonClass}>
                {t('bank.editor.confirmDelete')}
              </ActionButton>
              <ActionButton
                ref={deleteCancel}
                busy={false}
                onClick={() => {
                  setDeleteId(null);
                }}
                className={quietButtonClass}
              >
                {t('bank.editor.cancel')}
              </ActionButton>
            </FormActions>
          </div>
        )}
      </ModalDialog>
      <MaterialPicker
        open={picker !== null}
        returnFocus={pickerOpener}
        onChoose={chooseMaterial}
        onClose={closePicker}
      />
      <PreviewDialog
        assignment={preview}
        returnFocus={previewButton}
        onClose={() => {
          setPreview(null);
        }}
      />
    </div>
  );
}

function EditorContent({
  taskId,
  onCreated,
  epoch,
  onReloaded,
}: {
  readonly taskId: string;
  readonly onCreated: OnCreated;
  readonly epoch: number;
  readonly onReloaded: () => void;
}): ReactElement {
  const client = useApiClient();
  const creating = taskId === 'new';
  const nodes = useQuery({
    queryKey: bankNodesKey,
    queryFn: ({ signal }) => fetchNodes(client, signal),
    retry: false,
  });
  const task = useQuery({
    queryKey: ownTaskKey(taskId),
    queryFn: ({ signal }) => fetchOwnTask(client, taskId, signal),
    enabled: !creating,
    retry: false,
  });

  if (!creating && task.isError && asApiError(task.error).status === 404) {
    return <NotFoundContent />;
  }
  const failure = nodes.isError
    ? nodes.error
    : !creating && task.isError && task.data === undefined
      ? task.error
      : null;
  if (failure !== null) {
    return (
      <LoadFailed
        error={asApiError(failure)}
        onRetry={() => {
          void nodes.refetch();
          if (!creating) {
            void task.refetch();
          }
        }}
      />
    );
  }
  if (nodes.data === undefined || (!creating && task.data === undefined)) {
    return <DelayedLoading />;
  }
  return (
    <Editor
      key={epoch}
      initial={creating ? null : (task.data ?? null)}
      nodes={nodes.data}
      onCreated={onCreated}
      onReload={async () => {
        const reloaded = await task.refetch();
        if (reloaded.data === undefined || reloaded.isError) {
          return false;
        }
        onReloaded();
        return true;
      }}
    />
  );
}

export function OwnTaskEditorPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const location = useLocation();
  const { taskId = 'new' } = useParams();
  const [searchParams] = useSearchParams();
  const fromLibrary = openedFromLibrary(searchParams);
  const navigate = useNavigate();
  const [created, setCreated] = useState<{ id: string; key: string; intent: CreationOutcome } | null>(null);
  const arrival = created?.id === taskId ? created : null;
  const client = useApiClient();
  const bankTexts = useFeatureTexts('bank', bankTextLoaders);
  const builderTexts = useFeatureTexts('builder', builderTextLoaders);
  const assignmentTexts = useFeatureTexts('assignment', assignmentTextLoaders);
  const ready = bankTexts.ready && builderTexts.ready && assignmentTexts.ready;
  const failed = bankTexts.failed || builderTexts.failed || assignmentTexts.failed;
  const creating = taskId === 'new';
  const [reloads, setReloads] = useState<{ readonly taskId: string; readonly epoch: number }>({ taskId, epoch: 0 });
  const epoch = reloads.taskId === taskId ? reloads.epoch : 0;
  const task = useQuery({
    queryKey: ownTaskKey(taskId),
    queryFn: ({ signal }) => fetchOwnTask(client, taskId, signal),
    enabled: !creating && me.email_verified,
    retry: false,
  });
  const missing = !creating && task.isError && asApiError(task.error).status === 404;
  const heading = !ready
    ? t('page.bankTask')
    : missing
      ? t('page.notFound')
      : creating
        ? t('bank.editor.newHeading')
        : task.data === undefined
          ? t('page.bankTask')
          : task.data.title.trim() === ''
            ? t('bank.editor.untitled')
            : task.data.title;

  return (
    <Page
      headingText={heading}
      headingDir="auto"
      focusTitle={missing || epoch > 0 || arrival?.intent === 'save'}
      focusRequest={epoch}
      {...(ready
        ? {
            back: fromLibrary ? (
              <FolderBack folderId={task.data?.folder_id ?? libraryFolderOf(searchParams)} />
            ) : (
              <BackButton to={bankAddress('own')} label={t('bank.editor.back')} />
            ),
          }
        : {})}
    >
      {ready ? (
        <>
          {me.email_verified ? (
            <EditorContent
              key={creating ? location.key : (arrival?.key ?? taskId)}
              taskId={taskId}
              onCreated={(id, intent) => {
                flushSync(() => {
                  setCreated({ id, key: location.key, intent });
                });
                void navigate(ownTaskAddress(id), { replace: true });
              }}
              epoch={epoch}
              onReloaded={() => {
                setReloads({ taskId, epoch: epoch + 1 });
              }}
            />
          ) : (
            <ConfirmBankPrompt />
          )}
        </>
      ) : failed ? (
        <LoadFailed
          error={asApiError(undefined)}
          onRetry={() => {
            bankTexts.retry();
            builderTexts.retry();
            assignmentTexts.retry();
          }}
        />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
