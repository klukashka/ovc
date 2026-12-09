import { fireEvent } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { lastInputWasKeyboard } from './inputModality.ts';

describe('the most recent input', () => {
  test('Option+Tab, which reaches links and buttons in Safari, counts as the keyboard', () => {
    fireEvent.pointerDown(document.body);

    fireEvent.keyDown(document.body, { key: 'Tab', altKey: true });

    expect(lastInputWasKeyboard()).toBe(true);
  });

  test('another key pressed with Option after a pointer press leaves the pointer as the most recent input', () => {
    fireEvent.pointerDown(document.body);

    fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true });

    expect(lastInputWasKeyboard()).toBe(false);
  });
});
