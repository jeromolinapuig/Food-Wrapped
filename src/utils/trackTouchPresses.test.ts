import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { trackTouchPresses } from './trackTouchPresses';

const primaryTouch = { pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0 };
const pressed = 'data-bw-pressed';

describe('trackTouchPresses', () => {
  let stopTracking: () => void;

  beforeEach(() => {
    document.body.innerHTML = '<button><span>Open</span></button><button disabled>Disabled</button>';
    stopTracking = trackTouchPresses();
  });

  afterEach(() => {
    stopTracking();
    document.body.replaceChildren();
  });

  it('marks the control while a touch is held and clears it on release', () => {
    const button = screen.getByRole('button', { name: 'Open' });
    fireEvent.pointerDown(screen.getByText('Open'), primaryTouch);
    expect(button).toHaveAttribute(pressed);

    fireEvent.pointerUp(document.body, { ...primaryTouch, pointerId: 2 });
    expect(button).toHaveAttribute(pressed);
    fireEvent.pointerUp(document.body, primaryTouch);
    expect(button).not.toHaveAttribute(pressed);
  });

  it('clears canceled presses and ignores mouse input and disabled controls', () => {
    const button = screen.getByRole('button', { name: 'Open' });
    const disabled = screen.getByRole('button', { name: 'Disabled' });
    fireEvent.pointerDown(disabled, primaryTouch);
    fireEvent.pointerDown(button, { ...primaryTouch, pointerType: 'mouse' });
    expect(disabled).not.toHaveAttribute(pressed);
    expect(button).not.toHaveAttribute(pressed);

    fireEvent.pointerDown(button, primaryTouch);
    fireEvent.pointerCancel(button, primaryTouch);
    expect(button).not.toHaveAttribute(pressed);

    fireEvent.pointerDown(button, primaryTouch);
    fireEvent.pointerDown(button, { ...primaryTouch, pointerId: 2, isPrimary: false });
    expect(button).not.toHaveAttribute(pressed);
  });
});
