import { type ReactElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { UploadIcon } from '../../components/ui/icons.tsx';
import { LoadFailed } from '../../components/ui/LoadState.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { UploadDialog } from '../library/LibraryDialogs.tsx';
import { libraryTextLoaders } from '../library/texts.ts';
import { LibraryUpload } from '../library/upload.ts';
import { type PickedMaterial, pickedFromLibrary } from './materials.ts';
import { useMaterialTexts } from './materialTexts.ts';

export function DeviceMaterial({
  className,
  describedBy,
  disabled,
  onAdded,
}: {
  readonly className: string;
  readonly describedBy: string;
  readonly disabled: boolean;
  readonly onAdded: (material: PickedMaterial) => void;
}): ReactElement {
  const texts = useMaterialTexts();
  const library = useFeatureTexts('library', libraryTextLoaders);
  const me = useSignedInAccount();
  const session = useSession();
  const client = useApiClient();
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [upload, setUpload] = useState<LibraryUpload | null>(null);
  const [error, setError] = useState<'oneFile' | 'expiredUpload' | null>(null);
  const unavailable = disabled || me.role !== 'tutor' || me.state !== 'active' || !library.ready || upload !== null;
  useEffect(
    () => (): void => {
      upload?.cancel();
    },
    [upload],
  );

  function accept(files: FileList | null): void {
    if (unavailable || !files || files.length === 0) return;
    const file = files.item(0);
    if (files.length !== 1 || file === null) {
      setError('oneFile');
      return;
    }
    setError(null);
    setUpload(new LibraryUpload(client, session, file));
  }

  return (
    <>
      <input
        ref={input}
        className="sr-only"
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        disabled={unavailable}
        onChange={(event) => {
          accept(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />
      <button
        type="button"
        className={className}
        ref={opener}
        aria-describedby={describedBy}
        aria-haspopup="dialog"
        aria-disabled={unavailable}
        onClick={() => {
          if (!unavailable) input.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = unavailable ? 'none' : 'copy';
        }}
        onDrop={(event) => {
          event.preventDefault();
          accept(event.dataTransfer.files);
        }}
      >
        <UploadIcon />
        {texts.device}
      </button>
      {library.failed ? (
        <div className="col-span-full">
          <LoadFailed error={asApiError(undefined)} onRetry={library.retry} />
        </div>
      ) : null}
      {error === null ? null : (
        <p role="alert" className="col-span-full text-small text-danger">
          {texts[error]}
        </p>
      )}
      {createPortal(
        <UploadDialog
          upload={upload}
          folderId={null}
          returnFocus={opener}
          onClose={() => {
            setUpload(null);
          }}
          onGone={() => {
            setUpload(null);
            setError('expiredUpload');
          }}
          onSaved={(item) => {
            setUpload(null);
            onAdded(pickedFromLibrary(item));
          }}
        />,
        document.body,
      )}
    </>
  );
}
