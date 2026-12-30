const controlSelector = 'button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], .MuiButtonBase-root';
const pressedAttribute = 'data-bw-pressed';

export function trackTouchPresses() {
  const controller = new AbortController();
  const { signal } = controller;
  let pressed: { element: Element; pointerId: number } | null = null;

  const clearPress = () => {
    pressed?.element.removeAttribute(pressedAttribute);
    pressed = null;
  };

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;

    clearPress();
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;

    const element = event.target.closest(controlSelector);
    if (!element || element.matches(':disabled, [aria-disabled="true"], .Mui-disabled')) return;

    pressed = { element, pointerId: event.pointerId };
    element.setAttribute(pressedAttribute, '');
  }, { capture: true, passive: true, signal });

  const endPress = (event: PointerEvent) => {
    if (event.pointerId === pressed?.pointerId) clearPress();
  };

  document.addEventListener('pointerup', endPress, { capture: true, passive: true, signal });
  document.addEventListener('pointercancel', endPress, { capture: true, passive: true, signal });
  window.addEventListener('blur', clearPress, { signal });

  return () => {
    clearPress();
    controller.abort();
  };
}
