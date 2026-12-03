import { type ComponentType, type ReactElement, useEffect, useState } from 'react';

import { DelayedLoading, ModuleLoadFailed, useHeadingHandOffOnUnmount } from '../components/ui/LoadState.tsx';
import { Page, type PageWidth } from '../components/ui/Page.tsx';

function PageLoading({ width }: { readonly width: PageWidth }): ReactElement {
  useHeadingHandOffOnUnmount();

  return (
    <Page width={width}>
      <DelayedLoading />
    </Page>
  );
}

function pageLoadFailed(width: PageWidth): ComponentType {
  return function PageLoadFailed(): ReactElement {
    return (
      <Page width={width}>
        <ModuleLoadFailed />
      </Page>
    );
  };
}

class PageModule {
  private page: ComponentType | null = null;
  private loading: Promise<ComponentType> | null = null;
  private readonly load: () => Promise<ComponentType>;
  readonly width: PageWidth;

  constructor(load: () => Promise<ComponentType>, width: PageWidth) {
    this.load = load;
    this.width = width;
  }

  loaded(): ComponentType | null {
    return this.page;
  }

  start(): Promise<ComponentType> {
    this.loading ??= this.load().then(
      (page) => this.keep(page),
      (error: unknown) => {
        console.error('page_load_failed', error instanceof Error ? error.name : typeof error);
        return this.keep(pageLoadFailed(this.width));
      },
    );
    return this.loading;
  }

  private keep(page: ComponentType): ComponentType {
    this.page = page;
    return page;
  }
}

function LazyRoute({ module }: { readonly module: PageModule }): ReactElement {
  const [LoadedPage, setLoadedPage] = useState<ComponentType | null>(() => module.loaded());

  useEffect(() => {
    if (LoadedPage !== null) {
      return undefined;
    }
    let mounted = true;
    void module.start().then((page) => {
      if (mounted) {
        setLoadedPage(() => page);
      }
    });
    return (): void => {
      mounted = false;
    };
  }, [LoadedPage, module]);

  return LoadedPage === null ? <PageLoading width={module.width} /> : <LoadedPage />;
}

let pageModules = 0;

export function lazyPage(load: () => Promise<ComponentType>, width: PageWidth = 'reading'): ReactElement {
  pageModules += 1;
  return <LazyRoute key={`page-module-${String(pageModules)}`} module={new PageModule(load, width)} />;
}
