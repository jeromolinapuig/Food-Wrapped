import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppTheme } from '../../theme';
import type { MapLocationResult } from '../../utils/mapDeviceLocation';
import { EMPTY_VISIT, type CatalogPlace, type RestaurantVisit } from '../../utils/restaurantVisit';
import RestaurantMapDialog from './RestaurantMapDialog';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => void>(),
  setData: vi.fn(),
  addSource: vi.fn(),
  addLayer: vi.fn(),
  easeTo: vi.fn(),
  jumpTo: vi.fn(),
  locate: vi.fn(),
  findPlace: vi.fn(),
  remove: vi.fn(),
  mapPlaces: vi.fn(),
  findNames: vi.fn(),
  findCity: vi.fn(),
  catalog: vi.fn(),
  fail: false,
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: {} }));
vi.mock('@mui/icons-material', () => ({ ArrowBackRounded: () => null, LocationOnRounded: () => null, MyLocationRounded: () => null, SearchRounded: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../utils/restaurantVisit', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/restaurantVisit')>(), findCatalogPlaces: mocks.catalog,
}));
vi.mock('../../utils/mapDeviceLocation', () => ({ requestMapLocation: mocks.locate }));
vi.mock('../../utils/restaurantMap', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/restaurantMap')>(),
  findMapPlaces: mocks.mapPlaces, findMapCity: mocks.findCity, findMapNames: mocks.findNames, findMapPlace: mocks.findPlace,
}));
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: vi.fn(),
  NavigationControl: class {},
  Map: class {
    constructor() { if (mocks.fail) throw new Error('No WebGL'); }
    touchZoomRotate = { disableRotation: vi.fn() };
    addControl = vi.fn();
    addSource = mocks.addSource;
    addLayer = mocks.addLayer;
    getSource = () => ({ setData: mocks.setData });
    getBounds = () => ({ getSouth: () => 39.46, getNorth: () => 39.49, getWest: () => -0.39, getEast: () => -0.35 });
    getZoom = () => 14;
    easeTo = mocks.easeTo;
    jumpTo = mocks.jumpTo;
    remove = mocks.remove;
    resize = vi.fn();
    on(name: string, layer: string | ((...args: unknown[]) => void), fn?: (...args: unknown[]) => void) {
      mocks.handlers.set(name, typeof layer === 'string' ? fn! : layer);
    }
  },
}));
const place: CatalogPlace = { id: 'one', name: 'Test Burger', city: 'Valencia', country_code: 'ES', address: 'Example street', latitude: 39.47, longitude: -0.37, category: 'burger_restaurant' };
const renderMap = (onSelect = vi.fn(), onClose = vi.fn(), visit: RestaurantVisit = EMPTY_VISIT) => render(<ThemeProvider theme={createAppTheme('dark').muiTheme}>
  <RestaurantMapDialog visit={visit} photo={null} onSelect={onSelect} onClose={onClose} />
</ThemeProvider>);
describe('Restaurant map dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.handlers.clear(); mocks.fail = false;
    mocks.mapPlaces.mockResolvedValue({ places: [place], truncated: false });
    mocks.findNames.mockResolvedValue([]);
    mocks.findCity.mockResolvedValue(null);
    mocks.catalog.mockResolvedValue([place]);
    mocks.locate.mockResolvedValue({ status: 'denied' });
    mocks.findPlace.mockResolvedValue(place);
  });
  it('loads the visible region, selects a rendered point and only confirms explicitly', async () => {
    const onSelect = vi.fn();
    const view = renderMap(onSelect);
    await waitFor(() => expect(mocks.handlers.has('load')).toBe(true));
    act(() => mocks.handlers.get('load')?.());
    await screen.findByText('addEntry.mapTap');
    expect(mocks.addLayer).toHaveBeenCalledWith(expect.objectContaining({ source: 'bw-places', type: 'circle' }));
    expect(mocks.mapPlaces).toHaveBeenCalledWith({ south: 39.46, north: 39.49, west: -0.39, east: -0.35 });
    expect(screen.getByRole('button', { name: 'addEntry.mapSelect' })).toBeDisabled();
    act(() => mocks.handlers.get('click')?.({ features: [{ properties: { id: 'one' } }] }));
    expect(await screen.findByText('Test Burger')).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapSelect' }));
    expect(onSelect).toHaveBeenCalledWith(place);
    view.unmount();
    expect(mocks.remove).toHaveBeenCalled();
  });
  it('requests location on opening and centers the camera without selecting a venue', async () => {
    mocks.locate.mockResolvedValue({ status: 'located', view: { center: [-0.375, 39.475], zoom: 15 } });
    const onSelect = vi.fn();
    renderMap(onSelect);
    await waitFor(() => expect(mocks.jumpTo).toHaveBeenCalledWith({ center: [-0.375, 39.475], zoom: 15 }));
    expect(mocks.locate).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('addEntry.mapSearchPlaceholder')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addEntry.mapSelect' })).toBeDisabled();
  });
  it('manual map interaction wins over a late device location', async () => {
    let finish!: (value: MapLocationResult) => void;
    mocks.locate.mockReturnValue(new Promise<MapLocationResult>(resolve => { finish = resolve; }));
    renderMap();
    await waitFor(() => expect(mocks.locate).toHaveBeenCalled());
    act(() => mocks.handlers.get('dragstart')?.());
    await act(async () => finish({ status: 'located', view: { center: [-0.375, 39.475], zoom: 15 } }));
    expect(mocks.jumpTo).not.toHaveBeenCalled();
  });
  it('preserves a confirmed branch until the user deliberately chooses my location', async () => {
    renderMap(vi.fn(), vi.fn(), { ...EMPTY_VISIT, restaurant_place_id: 'one' });
    await waitFor(() => expect(mocks.jumpTo).toHaveBeenCalledWith({ center: [-0.37, 39.47], zoom: 16 }));
    expect(mocks.locate).not.toHaveBeenCalled();
    act(() => mocks.handlers.get('load')?.());
    mocks.locate.mockResolvedValue({ status: 'located', view: { center: [-0.375, 39.475], zoom: 15 } });
    fireEvent.click(await screen.findByRole('button', { name: 'addEntry.mapMyLocation' }));
    expect(mocks.locate).toHaveBeenCalledWith(true);
    await waitFor(() => expect(mocks.jumpTo).toHaveBeenLastCalledWith({ center: [-0.375, 39.475], zoom: 15 }));
  });
  it('allows manual catalog search and selection when WebGL is unavailable', async () => {
    mocks.fail = true;
    const onSelect = vi.fn();
    renderMap(onSelect);
    await screen.findByText('addEntry.mapUnavailable');
    fireEvent.change(screen.getByRole('textbox', { name: 'addEntry.mapSearchPlaceholder' }), { target: { value: 'Test' } });
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapSearch' }));
    fireEvent.click(await screen.findByText('Test Burger'));
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapSelect' }));
    expect(onSelect).toHaveBeenCalledWith(place);
  });
});
