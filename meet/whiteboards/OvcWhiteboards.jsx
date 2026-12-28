import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './ovc-whiteboards.css';
import { BoardFailure, captureBoard, pasteBoard } from './editor-boards';

let roomProof = '';
let importSession = null;
let pendingImports = new Map();

function importsFor(session) {
  if (session !== importSession) {
    importSession = session;
    pendingImports = new Map();
  }
  return pendingImports;
}
window.addEventListener('message', (event) => {
  const expected = window.meetingClientSettings?.public?.whiteboard?.ovcLibraryOrigin;
  if (!expected || event.origin !== expected || event.data?.type !== 'ovc-room-board-proof' ||
      typeof event.data.proof !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(event.data.proof)) return;
  roomProof = event.data.proof;
});
window.addEventListener('pagehide', () => {
  roomProof = '';
  importSession = null;
  pendingImports = new Map();
});

const labels = {
  ru: {
    trigger: 'Доска', save: 'Сохранить в библиотеку', open: 'Открыть доску', title: 'Название доски',
    close: 'Закрыть', working: 'Подождите…', saved: 'Доска сохранена', opened: 'Копия открыта',
    openedTemporary: 'Копия открыта в комнате. В библиотеке достигнут лимит сохранённых копий.',
    empty: 'Сохранённых досок пока нет', unsupported: 'Сохранить можно текст, фигуры и штрихи.',
    display: 'Открыть копию', failed: 'Действие не удалось. Проверьте, что урок ещё идёт, и попробуйте снова.',
    space: 'В текущей презентации недостаточно страниц для этой копии.',
    quota: 'В библиотеке больше нет места для новых досок.',
    rejoin: 'Чтобы открыть библиотеку, войдите в комнату из расписания OVC.',
    retryPages: 'Часть страниц открыта. Выберите эту доску ещё раз, чтобы продолжить.',
    originalChanged: 'В этой презентации остались страницы предыдущего открытия. Продолжите с той же версией доски или выберите новую презентацию.',
    pageNotice: 'При сохранении страницы переключаются у всех участников.',
  },
  en: {
    trigger: 'Whiteboard', save: 'Save to library', open: 'Open whiteboard', title: 'Whiteboard title',
    close: 'Close', working: 'Please wait…', saved: 'Whiteboard saved', opened: 'Copy opened',
    openedTemporary: 'The copy is open in the room. The library has reached its saved copy limit.',
    empty: 'You have no saved whiteboards yet', unsupported: 'You can save text, shapes and pen strokes.',
    display: 'Open a copy', failed: 'The action failed. Check that the lesson is still running and try again.',
    space: 'This presentation does not have enough pages for the copy.',
    quota: 'The library has no room for another whiteboard.',
    rejoin: 'Join the room from your OVC schedule to use the whiteboard library.',
    retryPages: 'Some pages opened. Choose the same whiteboard again to continue.',
    originalChanged: 'This presentation contains pages from an earlier opening. Continue with the same board revision or use a new presentation.',
    pageNotice: 'Saving switches pages for everyone in the room.',
  },
};

async function boardRequest(sessionToken, action, fields, signal) {
  if (!roomProof) throw new BoardFailure('rejoin');
  const result = await fetch(`/bigbluebutton/ovc/whiteboards/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-OVC-Meet-Session': sessionToken, 'X-OVC-Board-Proof': roomProof },
    body: JSON.stringify(fields),
    signal,
  });
  if (!result.ok) {
    if (result.status === 507) throw new BoardFailure('quota');
    if (result.status === 422) throw new BoardFailure('unsupported');
    throw new BoardFailure('failed');
  }
  const data = await result.json();
  return action === 'open' ? {
    snapshot: data,
    copy: result.headers.get('X-OVC-Board-Id'),
    retained: result.headers.get('X-OVC-Board-Retained') !== 'false',
  } : data;
}

export default function OvcWhiteboards({ locale, provider, darkTheme, enabled = true }) {
  const text = locale?.startsWith('ru') ? labels.ru : labels.en;
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState('');
  const running = useRef(null);
  const opener = useRef(null);

  useLayoutEffect(() => {
    if (!enabled) running.current?.abort();
    return () => running.current?.abort();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setView(null);
      setNotice(null);
    }
  }, [enabled]);

  function close() {
    setView(null);
    setNotice(null);
    opener.current?.focus();
  }

  async function run(task, completed) {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setNotice(null);
    try {
      const result = await task(controller.signal);
      if (!controller.signal.aborted) completed(result);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof BoardFailure ? error.code : 'failed');
    } finally {
      running.current = null;
      setBusy(false);
    }
  }

  function openLibrary() {
    setView('open');
    setItems([]);
    void run((signal) => boardRequest(provider.sessionToken(), 'list', {}, signal), (list) => setItems(list.items));
  }

  function save(event) {
    event.preventDefault();
    if (!title.trim()) return;
    void run(async (signal) => {
      const snapshot = await captureBoard(provider, signal);
      return boardRequest(provider.sessionToken(), 'save', { title: title.trim(), snapshot }, signal);
    }, () => {
      setView(null);
      setTitle('');
      setNotice('saved');
      opener.current?.focus();
    });
  }

  function open(board) {
    void run(async (signal) => {
      const presentation = provider.presentation();
      const session = provider.sessionToken();
      const { snapshot, copy, retained } = await boardRequest(session, 'open', { board }, signal);
      if (presentation !== provider.presentation() || session !== provider.sessionToken()) throw new BoardFailure('failed');
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(snapshot)));
      signal.throwIfAborted();
      const revision = new Uint8Array(hash).join('.');
      if (session !== provider.sessionToken()) throw new BoardFailure('failed');
      const openings = importsFor(session);
      const previous = openings.get(presentation);
      const alias = previous !== undefined && (previous.source === board || previous.copy === board ||
        (copy !== null && previous.copy === copy));
      if (previous !== undefined && (!alias || revision !== previous.revision)) throw new BoardFailure('originalChanged');
      if (previous?.active) throw new BoardFailure('retryPages');
      const progress = previous ?? { next: 0, presentation, revision, source: board, copy };
      if (copy !== null) progress.copy = copy;
      progress.active = true;
      openings.set(presentation, progress);
      try {
        const guardedProvider = {
          ...provider,
          presentation: () => provider.sessionToken() === session ? provider.presentation() : null,
        };
        await pasteBoard(guardedProvider, snapshot, signal, progress);
      } catch (error) {
        if (progress.next > 0 || progress.pending) throw new BoardFailure('retryPages');
        openings.delete(presentation);
        throw error;
      } finally {
        progress.active = false;
      }
      openings.delete(presentation);
      return retained;
    }, (retained) => {
      setView(null);
      setNotice(retained ? 'opened' : 'openedTemporary');
      opener.current?.focus();
    });
  }

  if (!enabled) return null;

  return (
    <div className="ovc-board-library" data-theme={darkTheme ? 'dark' : 'light'} onKeyDown={(event) => {
      if (event.key === 'Escape' && !busy) close();
    }}>
      <button type="button" ref={opener} aria-expanded={view !== null} disabled={busy} onClick={() => {
        if (view === null) {
          setNotice(null);
          setView('menu');
        } else close();
      }}>
        {text.trigger} <span aria-hidden="true">⌄</span>
      </button>
      {view !== null && (
        <section className="ovc-board-library-panel" aria-label={text.trigger} aria-busy={busy}>
          <button type="button" className="ovc-board-library-close" aria-label={text.close} disabled={busy} onClick={close}>
            <span aria-hidden="true">×</span>
          </button>
          {view === 'menu' && (
            <>
              <button type="button" onClick={() => setView('save')}>{text.save}</button>
              <button type="button" onClick={openLibrary}>{text.open}</button>
            </>
          )}
          {view === 'save' && (
            <form onSubmit={save}>
              {provider.pageCount() > 1 && <p>{text.pageNotice}</p>}
              <label>{text.title}<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required /></label>
              <button type="submit" disabled={busy || !title.trim()}>{text.save}</button>
            </form>
          )}
          {view === 'open' && !busy && (!notice || notice === 'retryPages' || notice === 'originalChanged') && (items.length === 0 ? <p>{text.empty}</p> : (
            <ul>{items.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => open(item.id)}>
                  <strong>{item.title}</strong><span>{text.display}</span>
                </button>
              </li>
            ))}</ul>
          ))}
        </section>
      )}
      <div className="ovc-board-library-status" role="status">{busy ? text.working : text[notice]}</div>
    </div>
  );
}
