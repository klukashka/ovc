import { type ComponentProps, type ReactElement, type ReactNode, createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';

import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { SettingsNav } from './SettingsNav.tsx';

const DialogContainerContext = createContext<HTMLElement | null | undefined>(undefined);

export function SettingsDialog(props: ComponentProps<typeof ModalDialog>): ReactElement | null {
  const container = useContext(DialogContainerContext);
  if (container === undefined) {
    return <ModalDialog {...props} />;
  }
  return container === null ? null : createPortal(<ModalDialog {...props} />, container);
}

export function SettingsLayout({
  children,
  navigation = true,
}: {
  readonly children: ReactNode;
  readonly navigation?: boolean;
}): ReactElement {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <DialogContainerContext value={container}>
      <div className="grid min-w-0 gap-6 desktop:grid-cols-[218px_minmax(0,var(--container-reading))] desktop:items-start">
        {navigation ? <SettingsNav /> : <div />}
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
      <div ref={setContainer} className="contents" />
    </DialogContainerContext>
  );
}
