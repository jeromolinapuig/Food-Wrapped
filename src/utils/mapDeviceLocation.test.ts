import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceMapView, requestMapLocation } from './mapDeviceLocation';

const mock = vi.hoisted(() => ({
  native: vi.fn(),
  check: vi.fn(),
  request: vi.fn(),
  position: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mock.native } }));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { checkPermissions: mock.check, requestPermissions: mock.request, getCurrentPosition: mock.position } }));

const coords = { latitude: 39.4734, longitude: -0.3758, accuracy: 10 };
const browserGeo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const permission = (coarseLocation: string) => ({ coarseLocation, location: 'denied' });
describe('map device location', () => {
  beforeEach(() => {
    vi.clearAllMocks(); mock.native.mockReturnValue(true);
    mock.check.mockResolvedValue(permission('prompt'));
    mock.request.mockResolvedValue(permission('granted'));
    mock.position.mockResolvedValue({ coords });
  });
  afterEach(() => {
    if (browserGeo) Object.defineProperty(navigator, 'geolocation', browserGeo);
    else Reflect.deleteProperty(navigator, 'geolocation');
  });
  it('rounds location locally and adapts zoom to accuracy', () => {
    expect(deviceMapView(coords)).toEqual({ center: [-0.375, 39.475], zoom: 15 });
    expect(deviceMapView({ ...coords, accuracy: 1500 })?.zoom).toBe(13);
    expect(deviceMapView({ ...coords, latitude: NaN })).toBeNull();
  });
  it('asks only for coarse native permission, then performs one non-high-accuracy lookup', async () => {
    expect(await requestMapLocation()).toEqual({ status: 'located', view: { center: [-0.375, 39.475], zoom: 15 } });
    expect(mock.request).toHaveBeenCalledWith({ permissions: ['coarseLocation'] });
    expect(mock.position).toHaveBeenCalledOnce();
    expect(mock.position).toHaveBeenCalledWith({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  });
  it('does not request again when granted, denied or previously declined', async () => {
    mock.check.mockResolvedValueOnce(permission('granted'));
    expect((await requestMapLocation()).status).toBe('located');
    expect(mock.request).not.toHaveBeenCalled();
    mock.position.mockClear();
    mock.check.mockResolvedValueOnce(permission('denied')).mockResolvedValueOnce(permission('prompt-with-rationale'));
    expect(await requestMapLocation()).toEqual({ status: 'denied' });
    expect(await requestMapLocation()).toEqual({ status: 'denied' });
    expect(mock.request).not.toHaveBeenCalled();
    expect(mock.position).not.toHaveBeenCalled();
  });
  it('allows a deliberate retry after a rationale but never fetches coordinates if denied', async () => {
    mock.check.mockResolvedValue(permission('prompt-with-rationale'));
    mock.request.mockResolvedValue(permission('denied'));
    expect(await requestMapLocation(true)).toEqual({ status: 'denied' });
    expect(mock.request).toHaveBeenCalledWith({ permissions: ['coarseLocation'] });
    expect(mock.position).not.toHaveBeenCalled();
  });
  it('handles disabled location services or native exceptions', async () => {
    mock.check.mockRejectedValueOnce({ code: 'OS-PLUG-GLOC-0007' });
    expect(await requestMapLocation()).toEqual({ status: 'unavailable' });
    mock.check.mockRejectedValueOnce({ code: 'OS-PLUG-GLOC-0003' });
    expect(await requestMapLocation()).toEqual({ status: 'denied' });
  });
  it('uses the browser permission prompt rather than native APIs on web', async () => {
    mock.native.mockReturnValue(false);
    const getCurrentPosition = vi.fn((resolve: (position: unknown) => void) => resolve({ coords }));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
    expect(await requestMapLocation()).toEqual({ status: 'located', view: { center: [-0.375, 39.475], zoom: 15 } });
    expect(getCurrentPosition).toHaveBeenCalledOnce();
    expect(mock.check).not.toHaveBeenCalled();
    getCurrentPosition.mockImplementationOnce((_resolve, reject?: (error: unknown) => void) => reject?.({ code: 1 }));
    expect(await requestMapLocation()).toEqual({ status: 'denied' });
  });
});
