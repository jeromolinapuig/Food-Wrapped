import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhotoRestaurantSelector } from './PhotoRestaurantSelector';
import type { CatalogPlace } from '../../utils/restaurantVisit';

vi.mock('@mui/icons-material', () => ({
  CheckRounded: () => null,
  ChevronRightRounded: () => null,
  CloseRounded: () => null,
  ExpandMoreRounded: () => null,
  LocationOnOutlined: () => null,
  MapRounded: () => null,
}));

const places: CatalogPlace[] = Array.from({ length: 6 }, (_, index) => ({
  id: String(index),
  name: `Burger ${index}`,
  address: `Street ${index}`,
  city: 'Murcia',
  country_code: 'ES',
  latitude: 38,
  longitude: -1,
  category: 'burger_restaurant',
}));

const baseProps = {
  places,
  selectedPlace: null,
  loading: false,
  selectingId: null,
  disabled: false,
  canRestore: true,
  manual: <input aria-label="Restaurant" />,
  onSelect: vi.fn(),
  onDismiss: vi.fn(),
  onRestore: vi.fn(),
  onChange: vi.fn(),
  onOpenMap: vi.fn(),
};

const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
afterEach(() => {
  vi.restoreAllMocks();
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
  else Reflect.deleteProperty(window, 'matchMedia');
});

function mockMotion(reduced: boolean) {
  const animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null as (() => void) | null }));
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: reduced })) });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    const outer = this.closest<HTMLElement>('.bw-photo-selector-frame');
    const height = outer?.dataset.view === 'suggestions'
      ? 80 + outer.querySelectorAll('.bw-photo-selector-list button').length * 50
      : outer?.dataset.view === 'selected' ? 85 : 105;
    return height;
  });
  return animate;
}

describe('PhotoRestaurantSelector motion', () => {
  it('animates the measured card size when expanding, selecting and dismissing', () => {
    const animate = mockMotion(false);
    const { rerender } = render(<PhotoRestaurantSelector {...baseProps} view="suggestions" />);
    expect(animate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.photoNearbyMore' }));
    expect(animate).toHaveBeenCalledWith(
      [{ height: '230px' }, { height: '380px' }],
      expect.objectContaining({ duration: 310 }),
    );
    for (const result of animate.mock.results) result.value.onfinish?.();
    rerender(<PhotoRestaurantSelector {...baseProps} view="selected" selectedPlace={places[0]} />);
    expect(animate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ height: '85px' })]),
      expect.objectContaining({ duration: 310 }),
    );
    for (const result of animate.mock.results) result.value.onfinish?.();
    rerender(<PhotoRestaurantSelector {...baseProps} view="manual" />);
    expect(screen.getByRole('textbox', { name: 'Restaurant' })).toBeInTheDocument();
    expect(animate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ height: '105px' })]),
      expect.objectContaining({ duration: 310 }),
    );
  });

  it('switches views without animation when reduced motion is enabled', () => {
    const animate = mockMotion(true);
    const { rerender } = render(<PhotoRestaurantSelector {...baseProps} view="suggestions" />);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.photoNearbyMore' }));
    expect(screen.getByRole('list')).toHaveTextContent('Burger 5');
    rerender(<PhotoRestaurantSelector {...baseProps} view="selected" selectedPlace={places[0]} />);
    expect(screen.getByRole('region', { name: 'addEntry.photoRestaurantSelected' })).toHaveTextContent('Burger 0');
    expect(animate).not.toHaveBeenCalled();
  });
});
