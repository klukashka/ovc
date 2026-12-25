import { type ReactElement, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { CloseButton } from '../../components/ui/CloseButton.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { ActionButton, FormActions, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { DocumentIcon, FolderIcon } from '../../components/ui/icons.tsx';
import { DeviceMaterial } from './DeviceMaterial.tsx';
import { MaterialPicker } from './MaterialPicker.tsx';
import { useMaterialTexts } from './materialTexts.ts';
import { type PickedMaterial, lessonMaterialLimit, sameMaterials } from './materials.ts';

const sourceClass = `${quietButtonClass} min-w-0 gap-2 rounded-md px-2 text-small font-medium [&>svg]:shrink-0`;

export function MaterialsField({
  busy,
  chosen,
  onChange,
  withDevice = false,
}: {
  readonly busy: boolean;
  readonly chosen: readonly PickedMaterial[];
  readonly onChange: (chosen: readonly PickedMaterial[]) => void;
  readonly withDevice?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const texts = useMaterialTexts();
  const headingId = useId();
  const pickerId = useId();
  const uploadHintId = useId();
  const limitHintId = useId();
  const library = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<readonly PickedMaterial[] | null>(null);
  const full = chosen.length >= lessonMaterialLimit;

  function closePicker(): void {
    setSelection(null);
  }

  function attach(): void {
    if (selection !== null && !sameMaterials(chosen, selection)) onChange(selection);
    closePicker();
  }

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span id={headingId} className="text-label">
          {texts.materials}
        </span>
        <span aria-live="polite" className="text-small text-text-muted">
          {texts.count(chosen.length, lessonMaterialLimit)}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] items-start gap-2 max-[375px]:grid-cols-1">
        <button
          type="button"
          ref={library}
          aria-disabled={busy}
          aria-haspopup="dialog"
          className={sourceClass}
          onClick={() => {
            if (!busy) setSelection(chosen);
          }}
        >
          <FolderIcon />
          {texts.fromLibrary}
        </button>
        {withDevice ? (
          <DeviceMaterial
            describedBy={full ? `${uploadHintId} ${limitHintId}` : uploadHintId}
            disabled={busy || full}
            className={sourceClass}
            onAdded={(material) => {
              if (!full && !chosen.some((item) => item.id === material.id)) {
                onChange([...chosen, { ...material, uploadedFromDevice: true }]);
              }
            }}
          />
        ) : null}
      </div>
      {withDevice ? (
        <p id={uploadHintId} className="text-small text-text-muted">
          {texts.uploadHint}
        </p>
      ) : null}
      {full ? (
        <p id={limitHintId} className="text-small text-text-muted">
          {texts.materialsLimit}
        </p>
      ) : null}
      {chosen.length === 0 ? null : (
        <ul aria-label={texts.materials} className="flex flex-col gap-1 border-t border-border pt-2">
          {chosen.map((material) => (
            <li key={material.id} className="flex min-h-14 items-center gap-2 rounded-md ps-1.5 hover:bg-hover">
              <span className="shrink-0 text-accent-text">
                <DocumentIcon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p dir="auto" className="text-label [overflow-wrap:anywhere]">
                  {material.title}
                </p>
                <p className="text-small text-text-muted">
                  {material.uploadedFromDevice === true ? texts.uploaded : texts.fromLibrary}
                </p>
              </div>
              <CloseButton
                label={texts.remove(material.title)}
                unavailable={busy}
                onClick={() => {
                  library.current?.focus();
                  onChange(chosen.filter((item) => item.id !== material.id));
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {createPortal(
        <ModalDialog
          open={selection !== null}
          busy={false}
          labelledBy={pickerId}
          returnFocus={library}
          initialFocus={search}
          onClose={closePicker}
        >
          {selection === null ? null : (
            <div
              className="flex flex-col gap-4"
              onInput={(event) => {
                event.stopPropagation();
              }}
              onChange={(event) => {
                event.stopPropagation();
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id={pickerId} className="text-heading">
                  {texts.fromLibrary}
                </h2>
                <CloseButton label={texts.close} onClick={closePicker} />
              </div>
              <MaterialPicker chosen={selection} searchField={search} onChange={setSelection} />
              <FormActions>
                <ActionButton busy={false} className={primaryButtonClass} onClick={attach}>
                  {texts.attach}
                </ActionButton>
                <ActionButton busy={false} className={quietButtonClass} onClick={closePicker}>
                  {t('newLesson.cancel')}
                </ActionButton>
              </FormActions>
            </div>
          )}
        </ModalDialog>,
        document.body,
      )}
    </div>
  );
}
