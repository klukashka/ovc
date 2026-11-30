type InputModality = 'keyboard' | 'pointer';

const modifierKeys: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta']);

let lastModality: InputModality = 'pointer';

function recordPointer(): void {
  lastModality = 'pointer';
}

function recordKeyboard(event: KeyboardEvent): void {
  if (event.metaKey || event.ctrlKey || event.altKey || modifierKeys.has(event.key)) {
    return;
  }
  lastModality = 'keyboard';
}

document.addEventListener('keydown', recordKeyboard, true);
document.addEventListener('pointerdown', recordPointer, true);
document.addEventListener('mousedown', recordPointer, true);

export function lastInputWasKeyboard(): boolean {
  return lastModality === 'keyboard';
}
