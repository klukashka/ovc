const copyable = new Set(['text', 'geo', 'draw']);
const MAX_PAGES = 32;
const emptyPage = { shapes: [], rootShapeIds: [], assets: [] };

export class BoardFailure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function selectPage(provider, number, signal, presentation) {
  const start = performance.now();
  signal.throwIfAborted();
  if (provider.presentation() !== presentation) throw new BoardFailure('failed');
  if (provider.currentPage() !== number) provider.goToPage(number);
  while (performance.now() - start < 5000) {
    signal.throwIfAborted();
    if (provider.presentation() !== presentation) throw new BoardFailure('failed');
    const editor = provider.editor();
    if (provider.currentPage() === number && editor && provider.isReady(editor, number)) {
      return editor;
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  throw new BoardFailure('failed');
}

function projectShape(shape) {
  if (!copyable.has(shape.type)) throw new BoardFailure('unsupported');
  return {
    id: shape.id, typeName: 'shape', type: shape.type, parentId: shape.parentId,
    x: shape.x, y: shape.y, index: shape.index, rotation: shape.rotation, opacity: shape.opacity,
    isLocked: shape.isLocked, meta: {},
    props: shape.type === 'geo' ? { ...shape.props, url: '' } : shape.props,
  };
}

async function capturePage(provider, editor, number, presentation, signal) {
  if (provider.readPageAnnotations) {
    const annotations = await provider.readPageAnnotations(number, presentation);
    signal.throwIfAborted();
    if (provider.presentation() !== presentation || provider.currentPage() !== number ||
        !Array.isArray(annotations)) throw new BoardFailure('failed');
    const shapes = annotations.filter(({ id }) => !id.startsWith('shape:BG-')).map(projectShape);
    return { shapes, rootShapeIds: shapes.map(({ id }) => id), assets: [] };
  }
  const shapes = editor.getCurrentPageShapes().filter(({ id }) => !id.startsWith('shape:BG-'));
  if (shapes.length === 0) return emptyPage;
  if (shapes.some(({ type }) => !copyable.has(type))) throw new BoardFailure('unsupported');
  const captured = editor.getContentFromCurrentPage(shapes);
  if (!captured || captured.assets.length > 0) throw new BoardFailure('unsupported');
  return {
    shapes: captured.shapes.map(projectShape),
    rootShapeIds: captured.rootShapeIds,
    assets: [],
  };
}

export async function captureBoard(provider, signal) {
  const pages = [];
  const presentation = provider.presentation();
  const original = provider.currentPage();
  const pageCount = provider.pageCount();
  if (pageCount < 1 || pageCount > MAX_PAGES) throw new BoardFailure('unsupported');
  try {
    for (let number = 1; number <= pageCount; number += 1) {
      const editor = await selectPage(provider, number, signal, presentation);
      pages.push({ content: await capturePage(provider, editor, number, presentation, signal) });
    }
    while (pages.length > 1 && pages[pages.length - 1].content.shapes.length === 0) pages.pop();
    return { version: 1, pages };
  } finally {
    if (!signal.aborted && provider.presentation() === presentation && provider.currentPage() !== original) provider.goToPage(original);
  }
}

export async function pasteBoard(provider, snapshot, signal, progress) {
  if (snapshot.version !== 1 || !Array.isArray(snapshot.pages) || snapshot.pages.length > MAX_PAGES) {
    throw new BoardFailure('unsupported');
  }
  if (snapshot.pages.length > provider.pageCount()) throw new BoardFailure('space');
  for (const { content } of snapshot.pages) {
    if (!Array.isArray(content.shapes) || content.assets.length > 0 ||
        content.shapes.some(({ type }) => !copyable.has(type))) {
      throw new BoardFailure('unsupported');
    }
  }
  for (let index = progress.next; index < snapshot.pages.length; index += 1) {
    const { content } = snapshot.pages[index];
    const editor = await selectPage(provider, index + 1, signal, progress.presentation);
    signal.throwIfAborted();
    if (provider.presentation() !== progress.presentation || provider.currentPage() !== index + 1) {
      throw new BoardFailure('failed');
    }
    if (content.shapes.length > 0) {
      if (!progress.pending) {
        progress.pending = { ids: insertPage(provider, editor, content) };
      }
      if (provider.readPageAnnotations) {
        await waitForPublished(provider, index + 1, progress.presentation, progress.pending.ids, signal);
      }
      progress.pending = null;
    }
    progress.next = index + 1;
  }
  if (snapshot.pages.length > 0) await selectPage(provider, 1, signal, progress.presentation);
}

async function waitForPublished(provider, number, presentation, ids, signal) {
  const expires = performance.now() + 8000;
  while (performance.now() < expires) {
    signal.throwIfAborted();
    if (provider.presentation() !== presentation || provider.currentPage() !== number) {
      throw new BoardFailure('failed');
    }
    const current = await provider.readPageAnnotations(number, presentation);
    signal.throwIfAborted();
    if (provider.presentation() !== presentation || provider.currentPage() !== number) {
      throw new BoardFailure('failed');
    }
    if (Array.isArray(current)) {
      const recorded = new Set(current.map(({ id }) => id));
      if (ids.every((id) => recorded.has(id))) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new BoardFailure('failed');
}

function insertPage(provider, editor, content) {
  const original = new Set(editor.getCurrentPageShapes().map(({ id }) => id));
  if (original.size + content.shapes.length > provider.shapeLimit()) throw new BoardFailure('unsupported');
  const added = () => editor.getCurrentPageShapes().filter(({ id }) => !original.has(id)).map(({ id }) => id);
  editor.setSelectedShapes([]);
  try {
    editor.putContentOntoCurrentPage({
      schema: editor.store.schema.serialize(),
      rootShapeIds: content.rootShapeIds,
      assets: [],
      shapes: content.shapes.map((shape) => ({
        id: shape.id, typeName: 'shape', type: shape.type, parentId: editor.getCurrentPageId(),
        x: shape.x, y: shape.y, index: shape.index, rotation: shape.rotation, opacity: shape.opacity,
        isLocked: false, meta: {}, props: shape.props,
      })),
    }, { preserveIds: false, preservePosition: true });
    const ids = added();
    if (ids.length !== content.shapes.length) throw new BoardFailure('unsupported');
    return ids;
  } catch (error) {
    editor.deleteShapes(added());
    throw error;
  }
}
