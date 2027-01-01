import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AddEntryModal } from './AddEntryModal';
import { setPhotoLocationPreference } from '../../lib/photoLocationPreference';
import { formatLocalDateTime } from '../../utils/datetime';

const nativePhotoMock = vi.hoisted(() => ({
  isAndroidPhotoDevice: vi.fn(() => false),
  isNativeAndroidPhotoPicker: vi.fn(() => false),
  pickNativeRestaurantPhoto: vi.fn(),
}));
vi.mock('../../lib/nativePhotoLocation', () => nativePhotoMock);

const photoMetadataMock = vi.hoisted(() => vi.fn());
const photoGpsMock = vi.hoisted(() => vi.fn());
const cropImageMock = vi.hoisted(() => vi.fn());
const compressImageMock = vi.hoisted(() => vi.fn());
const preparePhotoForCropMock = vi.hoisted(() => vi.fn());
const entryDraftMock = vi.hoisted(() => ({
  load: vi.fn(),
  upsert: vi.fn(),
  deleteDraft: vi.fn(),
  uploadPhoto: vi.fn(),
  deletePhoto: vi.fn(),
}));

const supabaseMock = vi.hoisted(() => {
  const state = {
    visitEnabled: false,
    catalogRows: [] as Array<Record<string, unknown>>,
    restaurantRows: [] as Array<{ id: string; name: string }>,
    restaurantOrQuery: '',
    entriesInsert: vi.fn().mockResolvedValue({ error: null }),
    entriesUpdate: vi.fn(),
    restaurantsUpsert: vi.fn(),
    burgersInsert: vi.fn(),
    wishlistMatch: vi.fn().mockResolvedValue({ error: null }),
    storageUpload: vi.fn().mockResolvedValue({ error: null }),
  };

  const createRestaurantQuery = () => {
    const query = {
      select: vi.fn(() => query),
      or: vi.fn((condition: string) => {
        state.restaurantOrQuery = condition;
        return query;
      }),
      order: vi.fn(() => query),
      limit: vi
        .fn()
        .mockImplementation(async () => ({
          data: state.restaurantRows,
          error: null,
        })),
      upsert: state.restaurantsUpsert.mockImplementation(
        (payload: { name: string }) => ({
          select: () => ({
            maybeSingle: async () => ({
              data: { id: 'new-restaurant', name: payload.name },
              error: null,
            }),
          }),
        }),
      ),
    };
    return query;
  };

  return {
    state,
    from: vi.fn((table: string) => {
      if (table === 'restaurants') return createRestaurantQuery();
      if (table === 'entries') {
        return {
          select: () => ({
            limit: async () => ({ data: [], error: state.visitEnabled ? null : new Error('schema unavailable') }),
            eq: () => ({ maybeSingle: async () => ({ data: null, error: state.visitEnabled ? null : new Error('schema unavailable') }) }),
          }),
          insert: state.entriesInsert,
          update: state.entriesUpdate.mockImplementation(() => ({
            eq: vi.fn().mockResolvedValue({ error: null }),
          })),
        };
      }
      if (table === 'restaurant_catalog_places') {
        const query = { select: () => query, ilike: () => query, eq: () => query, gte: () => query, lt: () => query, order: () => query, range: async () => ({ data: state.catalogRows, error: null }), limit: async () => ({ data: state.catalogRows, error: null }) };
        return query;
      }
      if (table === 'burgers') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              ilike: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi
                    .fn()
                    .mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          })),
          insert: state.burgersInsert.mockImplementation(
            (payload: { name: string; meat_type: string }) => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'burger-1',
                    name: payload.name,
                    meat_type: payload.meat_type,
                  },
                  error: null,
                }),
              }),
            }),
          ),
        };
      }
      if (table === 'burger_wishlist') {
        return {
          delete: () => ({ match: state.wishlistMatch }),
        };
      }
      return {};
    }),
  };
});

vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: supabaseMock.from,
    storage: {
      from: () => ({
        upload: supabaseMock.state.storageUpload,
        getPublicUrl: vi.fn(() => ({
          data: { publicUrl: 'https://example.com/photo.jpg' },
        })),
      }),
    },
  },
}));

vi.mock('../../utils/photoMetadata', () => ({
  getPhotoTakenDateTime: photoMetadataMock,
  getPhotoLocation: photoGpsMock,
}));

vi.mock('../../utils/cropImage', () => ({
  cropImageFile: cropImageMock,
}));

vi.mock('../../utils/image', () => ({
  compressImage: compressImageMock,
}));

vi.mock('../../utils/photoFile', () => ({
  preparePhotoForCrop: preparePhotoForCropMock,
}));

vi.mock('../../utils/entryDraft', () => ({
  loadEntryDraft: entryDraftMock.load,
  upsertEntryDraft: entryDraftMock.upsert,
  deleteEntryDraft: entryDraftMock.deleteDraft,
  uploadEntryDraftPhoto: entryDraftMock.uploadPhoto,
  deleteEntryDraftPhoto: entryDraftMock.deletePhoto,
}));

vi.mock('react-image-crop', async (importOriginal) => {
  const { convertToPixelCrop } = await importOriginal<typeof import('react-image-crop')>();
  return {
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    convertToPixelCrop,
  };
});

vi.mock('../RestaurantMap/RestaurantMapDialog', () => ({
  default: ({ onClose, onSelect }: { onClose: () => void; onSelect: (place: unknown) => void }) => <div data-testid="restaurant-map">
    <button onClick={onClose}>Close map</button>
    <button onClick={() => onSelect({ id: 'map-branch', name: 'Hundred Burgers', city: 'Valencia', country_code: 'ES', address: 'Example street', latitude: 39.47, longitude: -0.37, category: 'burger_restaurant' })}>Confirm branch</button>
  </div>,
}));
vi.mock('@mui/material', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  InputAdornment: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  IconButton: ({ children, onClick, disabled, 'aria-label': ariaLabel }: ButtonHTMLAttributes<HTMLButtonElement>) =>
    <button type="button" aria-label={ariaLabel} onClick={onClick} disabled={disabled}>{children}</button>,
  Button: ({
    children,
    onClick,
    type = 'button',
    disabled,
    component,
    startIcon,
    'aria-label': ariaLabel,
  }: ButtonHTMLAttributes<HTMLButtonElement> & {
    children: ReactNode;
    component?: string;
    startIcon?: ReactNode;
  }) => {
    if (component === 'label') {
      return (
        <label aria-disabled={disabled}>
          {startIcon}
          {children}
        </label>
      );
    }
    return (
      <button
        type={type}
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={onClick}
      >
        {startIcon}
        {children}
      </button>
    );
  },
  CssBaseline: () => null,
  Checkbox: ({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (event: unknown, checked: boolean) => void }) =>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event, event.target.checked)} />,
  FormControlLabel: ({ control, label }: { control: ReactNode; label: string }) => <label>{control}{label}</label>,
  Autocomplete: ({ options, value, onChange }: { options: Array<{ code: string; label: string }>; value: { code: string } | null; onChange: (event: unknown, option: unknown) => void }) =>
    <select aria-label="addEntry.locationCountry" value={value?.code ?? ''} onChange={event => onChange(event, options.find(x => x.code === event.target.value) ?? null)}>
      <option value="">-</option>{options.map(x => <option key={x.code} value={x.code}>{x.label}</option>)}
    </select>,
  TextField: ({
    id,
    label,
    value,
    onChange,
    select,
    children,
    type,
    helperText,
    inputProps,
    slotProps,
    error,
  }: {
    id?: string;
    label?: string;
    value?: string;
    onChange?: (event: { target: { value: string } }) => void;
    select?: boolean;
    children?: ReactNode;
    type?: string;
    helperText?: ReactNode;
    inputProps?: InputHTMLAttributes<HTMLInputElement>;
    slotProps?: { input?: { endAdornment?: ReactNode } };
    error?: boolean;
  }) => (
    <div data-testid="mock-textfield">
    <label>
      {label}
      {select ? (
        <select
          id={id}
          value={value}
          aria-invalid={error}
          onChange={(event) =>
            onChange?.({ target: { value: event.target.value } })
          }
        >
          {children}
        </select>
      ) : (
        <input
          {...inputProps}
          id={id}
          type={type}
          value={value}
          aria-invalid={error}
          onChange={(event) =>
            onChange?.({ target: { value: event.target.value } })
          }
        />
      )}
      {helperText ? <span>{helperText}</span> : null}
    </label>
    {slotProps?.input?.endAdornment}
    </div>
  ),
  ThemeProvider: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  MenuItem: ({
    children,
    value,
  }: {
    children: ReactNode;
    value: string;
  }) => <option value={value}>{children}</option>,
}));

vi.mock('@mui/icons-material', () => {
  const Icon = (
    props: HTMLAttributes<HTMLSpanElement> & { sx?: unknown },
  ) => <span {...props} />;
  return {
    ArrowBackRounded: Icon,
    CameraAltRounded: Icon,
    CheckRounded: Icon,
    ChevronRightRounded: Icon,
    CloseRounded: Icon,
    HomeRounded: Icon,
    MapRounded: Icon,
    ExpandMoreRounded: Icon,
    LocationOnOutlined: Icon,
    PhotoLibraryRounded: Icon,
    RestaurantRounded: Icon,
    Star: Icon,
    StarBorder: Icon,
    StarHalf: Icon,
  };
});

vi.mock('../../context/PreferencesContext', () => ({
  usePreferences: () => ({ currency: 'EUR' }),
}));

vi.mock('../../theme', () => ({
  createAppTheme: () => ({
    colors: { accent: '#f0f', textMuted: '#999' },
    muiTheme: {},
  }),
}));

const defaultProps = {
  open: true,
  onClose: vi.fn(),
  onSaved: vi.fn(),
  session: { user: { id: 'u1' } } as never,
  theme: 'light' as const,
  mode: 'create' as const,
};

const restaurantEntry = {
  id: 'entry-1',
  datetime: '2026-04-01T12:00:00.000Z',
  rating: 4,
  price: 12,
  currency: 'EUR',
  is_burger: true,
  restaurantId: 'r1',
  restaurantName: 'Hundred',
  burgerId: 'b1',
  burgerName: 'Classic',
  meatType: 'beef' as const,
  burgerOrigin: 'restaurant' as const,
  photoUrl: 'https://example.com/original.jpg',
};

const savedDraft = {
  id: 'draft-1',
  user_id: 'u1',
  current_step: 3,
  datetime_input: '2026-07-20T13:45',
  datetime_manually_edited: true,
  burger_origin: 'homemade' as const,
  restaurant_id: null,
  restaurant_name: null,
  restaurant_approved_name: null,
  burger_id: null,
  burger_name: null,
  meat_type: 'beef' as const,
  homemade_ingredients: 'Cheddar y cebolla',
  rating_input: '',
  price_input: '',
  currency: 'EUR',
  additional_notes: '',
  photo_url: 'https://example.com/draft-burger.jpg',
  photo_path: 'u1/drafts/burger.jpg',
  created_at: '2026-07-20T12:00:00.000Z',
  updated_at: '2026-07-20T13:00:00.000Z',
};

const renderModal = (
  props: Partial<Parameters<typeof AddEntryModal>[0]> = {},
) => render(<AddEntryModal {...defaultProps} {...props} />);

const clickContinue = () =>
  fireEvent.click(
    screen.getByRole('button', {
      name: /addEntry\.(continue|continueWithoutPhoto)/,
    }),
  );

const selectOrigin = (origin: 'restaurant' | 'homemade') =>
  fireEvent.click(
    screen.getByRole('radio', { name: new RegExp(`addEntry.${origin}`) }),
  );

async function goToRestaurantIdentity() {
  selectOrigin('restaurant');
  clickContinue();
  expect(
    await screen.findByText('addEntry.steps.2.title'),
  ).toBeInTheDocument();
  clickContinue();
  expect(
    await screen.findByText('addEntry.restaurantIdentityTitle'),
  ).toBeInTheDocument();
}

async function selectRestaurantAndFillBurger() {
  supabaseMock.state.restaurantRows = [{ id: 'r1', name: 'Hundred' }];
  await act(async () => {
    fireEvent.change(screen.getByLabelText('addEntry.restaurantLabel'), {
      target: { value: 'Hundred' },
    });
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Hundred' }));
  await act(async () => {
    fireEvent.change(screen.getByLabelText('addEntry.burgerLabel'), {
      target: { value: 'Classic' },
    });
  });
}

async function goToRestaurantRating() {
  await goToRestaurantIdentity();
  await selectRestaurantAndFillBurger();
  clickContinue();
  expect(
    await screen.findByText('addEntry.steps.4.title'),
  ).toBeInTheDocument();
}

function fillRatingAndPrice() {
  fireEvent.click(
    screen.getByRole('button', { name: 'addEntry.score 4.5' }),
  );
  fireEvent.change(screen.getByLabelText('addEntry.restaurantPriceLabel'), {
    target: { value: '15.9' },
  });
}

beforeEach(() => {
  supabaseMock.state.restaurantRows = [];
  supabaseMock.state.visitEnabled = false;
  supabaseMock.state.catalogRows = [];
  entryDraftMock.load.mockReset().mockResolvedValue(null);
  entryDraftMock.upsert.mockReset().mockImplementation(async (input) => ({
    id: 'draft-1',
    ...input,
    created_at: '2026-07-25T10:00:00.000Z',
    updated_at: '2026-07-25T10:00:00.000Z',
  }));
  entryDraftMock.deleteDraft.mockReset().mockResolvedValue(undefined);
  entryDraftMock.uploadPhoto.mockReset().mockResolvedValue({
    path: 'u1/drafts/burger.jpg',
    url: 'https://example.com/draft-burger.jpg',
  });
  entryDraftMock.deletePhoto.mockReset().mockResolvedValue(undefined);
  photoMetadataMock.mockResolvedValue(null);
  photoGpsMock.mockResolvedValue(null);
  const processedFile = new File(['processed'], 'burger.jpg', {
    type: 'image/jpeg',
  });
  cropImageMock.mockResolvedValue(processedFile);
  compressImageMock.mockResolvedValue(processedFile);
  preparePhotoForCropMock.mockImplementation(
    async (file: File) => file,
  );
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:photo'),
      revokeObjectURL: vi.fn(),
    }),
  );
});

describe('AddEntryModal wizard', () => {
  const registrationSeed = {
    restaurant: { id: 'r1', name: 'Hundred' },
    burger: { id: 'b1', name: 'Classic', meat_type: 'beef' as const },
    datetime: '2026-04-01T12:15:23.000Z',
    price: 1800,
    currency: 'JPY',
    visit: { is_delivery: false, restaurant_place_id: 'p1', restaurant_city: 'Tokyo', restaurant_country_code: 'JP' },
  };

  it('logs a copied restaurant post with original currency, visit and date but personal rating, notes and photos', async () => {
    const onSaved = vi.fn();
    renderModal({ initialRegistration: registrationSeed, onSaved });
    expect(await screen.findByText('addEntry.registerAlsoPhotoHint')).toBeVisible();
    const dateInput = await screen.findByLabelText(/^addEntry\.datetime/);
    expect(dateInput).toHaveValue(formatLocalDateTime(new Date(registrationSeed.datetime)));
    expect(screen.queryByAltText('addEntry.photoAlt')).not.toBeInTheDocument();
    clickContinue();
    await screen.findByText('addEntry.restaurantIdentityTitle');
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Hundred');
    expect(screen.getByLabelText('addEntry.burgerLabel')).toHaveValue('Classic');
    expect(screen.getByText('Tokyo · Japan')).toBeInTheDocument();
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    expect(screen.getByText('addEntry.ratingEmpty')).toBeInTheDocument();
    expect(screen.getByLabelText('addEntry.restaurantPriceLabel')).toHaveValue(1800);
    expect(document.getElementById('bw-price-currency')).toHaveValue('JPY');
    expect(supabaseMock.state.entriesInsert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.score 3.5' }));
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    expect(document.getElementById('bw-notes')).toHaveValue('');
    expect(supabaseMock.state.entriesInsert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.publish' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(supabaseMock.state.entriesInsert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      user_id: 'u1', restaurant_id: 'r1', burger_id: 'b1', datetime: registrationSeed.datetime,
      price: 1800, currency: 'JPY', rating: 3.5, photo_url: null, extra_photo_paths: [],
      additional_notes: null, ...registrationSeed.visit,
    }));
    expect(supabaseMock.state.entriesUpdate).not.toHaveBeenCalled();
    expect(supabaseMock.state.burgersInsert).not.toHaveBeenCalled();
    expect(supabaseMock.state.restaurantsUpsert).not.toHaveBeenCalled();
  });

  it('preserves the shared date when adding or removing a personal photo', async () => {
    photoMetadataMock.mockResolvedValue('2026-03-04T12:30');
    renderModal({ initialRegistration: registrationSeed });
    const date = formatLocalDateTime(new Date(registrationSeed.datetime));
    expect(await screen.findByLabelText(/^addEntry\.datetime/)).toHaveValue(date);
    const galleryLabel = screen.getByText('addEntry.choosePhoto').closest('label');
    fireEvent.change(galleryLabel?.querySelector('input') as Element, {
      target: { files: [new File(['photo'], 'my-photo.jpg', { type: 'image/jpeg' })] },
    });
    const cropImage = await screen.findByAltText('addEntry.cropAlt');
    Object.defineProperty(cropImage, 'naturalWidth', { value: 800 });
    Object.defineProperty(cropImage, 'naturalHeight', { value: 600 });
    fireEvent.load(cropImage);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.crop' }));
    await waitFor(() => expect(compressImageMock).toHaveBeenCalled());
    expect(screen.getByLabelText(/^addEntry\.datetime/)).toHaveValue(date);
    fireEvent.click(await screen.findByRole('button', { name: 'addEntry.removePhoto' }));
    expect(screen.getByLabelText(/^addEntry\.datetime/)).toHaveValue(date);
    fireEvent.change(screen.getByLabelText(/^addEntry\.datetime/), { target: { value: '2026-04-02T18:45' } });
    expect(screen.getByLabelText(/^addEntry\.datetime/)).toHaveValue('2026-04-02T18:45');
  });

  it('does not overwrite an existing draft and offers to resume it', async () => {
    entryDraftMock.load.mockResolvedValue(savedDraft);
    renderModal({ initialRegistration: registrationSeed });
    await screen.findByText('addEntry.draft.resumeTitle');
    expect(entryDraftMock.deleteDraft).not.toHaveBeenCalled();
    expect(entryDraftMock.upsert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.draft.continue' }));
    expect(await screen.findByText('addEntry.homemadeIdentityTitle')).toBeVisible();
    expect(document.getElementById('bw-ingredients')).toHaveValue('Cheddar y cebolla');
  });

  it('can cancel the copied registration without touching an existing draft', async () => {
    entryDraftMock.load.mockResolvedValue(savedDraft);
    const onClose = vi.fn();
    renderModal({ initialRegistration: registrationSeed, onClose });
    await screen.findByText('addEntry.draft.resumeTitle');
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(entryDraftMock.deleteDraft).not.toHaveBeenCalled();
    expect(entryDraftMock.upsert).not.toHaveBeenCalled();
    expect(supabaseMock.state.entriesInsert).not.toHaveBeenCalled();
  });

  it('keeps the copied data when explicitly starting new instead of resuming a draft', async () => {
    entryDraftMock.load.mockResolvedValue(savedDraft);
    renderModal({ initialRegistration: registrationSeed });
    await screen.findByText('addEntry.draft.resumeTitle');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.draft.startNew' }));
    await waitFor(() => expect(entryDraftMock.deleteDraft).toHaveBeenCalledExactlyOnceWith('u1'));
    expect(await screen.findByLabelText(/^addEntry\.datetime/)).toHaveValue(formatLocalDateTime(new Date(registrationSeed.datetime)));
  });

  it('blocks copied registration if draft lookup fails and allows retry', async () => {
    entryDraftMock.load.mockRejectedValueOnce(new Error('offline'));
    renderModal({ initialRegistration: registrationSeed });
    expect(await screen.findByRole('alert')).toHaveTextContent('addEntry.draft.errors.load');
    expect(screen.getByRole('button', { name: /addEntry\.continue/ })).toBeDisabled();
    expect(entryDraftMock.deleteDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'feed.registerAlsoRetry' }));
    expect(await screen.findByLabelText(/^addEntry\.datetime/)).toHaveValue(formatLocalDateTime(new Date(registrationSeed.datetime)));
  });

  it('keeps delivery visible but only enables it for restaurant burgers', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal();
    const delivery = screen.getByRole('checkbox', { name: 'addEntry.delivery' });
    expect(delivery).toBeDisabled();
    selectOrigin('homemade');
    expect(delivery).toBeDisabled();
    await userEvent.click(delivery);
    expect(delivery).not.toBeChecked();
    expect(screen.queryByText('addEntry.deliveryUnknown')).not.toBeInTheDocument();

    selectOrigin('restaurant');
    await waitFor(() => expect(delivery).toBeEnabled());
    await userEvent.click(delivery);
    expect(delivery).toBeChecked();
    selectOrigin('homemade');
    expect(delivery).toBeDisabled();
    expect(delivery).not.toBeChecked();
    selectOrigin('restaurant');
    expect(delivery).toBeEnabled();
    expect(delivery).not.toBeChecked();
  });

  it('keeps delivery visible and disabled while editing a homemade burger', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal({ mode: 'edit', entry: restaurantEntry });
    const delivery = screen.getByRole('checkbox', { name: 'addEntry.delivery' });
    await waitFor(() => expect(delivery).toBeEnabled());
    selectOrigin('homemade');
    expect(delivery).toBeDisabled();
    expect(delivery).not.toBeChecked();
    await userEvent.click(delivery);
    expect(delivery).not.toBeChecked();
    selectOrigin('restaurant');
    expect(delivery).toBeEnabled();
    expect(delivery).not.toBeChecked();
  });

  it('saves delivery and optional country/city through the existing wizard', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal();
    selectOrigin('restaurant');
    const delivery = await screen.findByRole('checkbox', { name: 'addEntry.delivery' });
    await waitFor(() => expect(delivery).toBeEnabled());
    expect(delivery).not.toBeChecked();
    fireEvent.click(delivery);
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    clickContinue();
    await screen.findByText('addEntry.restaurantIdentityTitle');
    await selectRestaurantAndFillBurger();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    fireEvent.change(screen.getByLabelText('addEntry.locationCity'), { target: { value: 'Tokyo' } });
    fireEvent.change(screen.getByLabelText('addEntry.locationCountry'), { target: { value: 'JP' } });
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fillRatingAndPrice();
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.publish' }));
    await waitFor(() => expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(expect.objectContaining({
      is_delivery: true, restaurant_city: 'Tokyo', restaurant_country_code: 'JP', restaurant_place_id: null,
    })));
  });

  it('selects a real catalog venue without requiring manual restaurant creation', async () => {
    supabaseMock.state.visitEnabled = true;
    supabaseMock.state.catalogRows = [{ id: 'venue-123', name: 'Example Burger', city: 'Madrid', country_code: 'ES', address: 'Example street', latitude: 40.4, longitude: -3.7, category: 'restaurant' }];
    renderModal();
    await goToRestaurantIdentity();
    fireEvent.change(screen.getByLabelText('addEntry.restaurantLabel'), { target: { value: 'Example' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Example Burger · Example street · Madrid (ES)' }));
    await waitFor(() => expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Example Burger'));
    expect(screen.queryByText('addEntry.addRestaurantOption')).not.toBeInTheDocument();
    fireEvent.change(document.getElementById('bw-burger-name')!, { target: { value: 'Classic' } });
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fillRatingAndPrice();
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.publish' }));
    await waitFor(() => expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(expect.objectContaining({
      is_delivery: false, restaurant_city: 'Madrid', restaurant_country_code: 'ES', restaurant_place_id: 'venue-123',
    })));
  });

  it('opens the optional map, preserves the burger on cancel and confirms a chain branch', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal();
    await goToRestaurantIdentity();
    await selectRestaurantAndFillBurger();
    const mapButton = screen.getByRole('button', { name: 'addEntry.mapOpen' });
    expect(screen.getByLabelText('addEntry.restaurantLabel').closest('[data-testid="mock-textfield"]')).toContainElement(mapButton);
    expect(mapButton.closest('.bw-location-card')).toBeNull();
    const openMap = () => fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapOpen' }));
    openMap();
    fireEvent.click(await screen.findByRole('button', { name: 'Close map' }));
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Hundred');
    expect(screen.getByLabelText('addEntry.burgerLabel')).toHaveValue('Classic');
    openMap();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm branch' }));
    await screen.findByText('Example street');
    expect(screen.queryByLabelText('addEntry.locationCity')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addEntry.locationOptional' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.getByLabelText('addEntry.locationCity')).toHaveValue('Valencia');
    expect(screen.getByLabelText('addEntry.locationCountry')).toHaveValue('ES');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.queryByLabelText('addEntry.locationCity')).not.toBeInTheDocument();
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Hundred');
    expect(screen.getByLabelText('addEntry.burgerLabel')).toHaveValue('Classic');
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fillRatingAndPrice();
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.publish' }));
    await waitFor(() => expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(expect.objectContaining({
      restaurant_place_id: 'map-branch', restaurant_city: 'Valencia', restaurant_country_code: 'ES', is_delivery: false,
    })));
  });

  it('opens the map from the restaurant search field when editing an entry', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal({ mode: 'edit', entry: restaurantEntry });
    const mapButton = await screen.findByRole('button', { name: 'addEntry.mapOpen' });
    expect(screen.getByLabelText('addEntry.restaurantLabel').closest('[data-testid="mock-textfield"]')).toContainElement(mapButton);
    fireEvent.click(mapButton);
    fireEvent.click(await screen.findByRole('button', { name: 'Close map' }));
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Hundred');
  });

  it('clears a confirmed map venue from the optional details without clearing the burger', async () => {
    supabaseMock.state.visitEnabled = true;
    renderModal();
    await goToRestaurantIdentity();
    await selectRestaurantAndFillBurger();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapOpen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm branch' }));
    await screen.findByText('Example street');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.clearLocation' }));
    expect(screen.queryByText('Example street')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addEntry.locationOptional' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('Hundred');
    expect(screen.getByLabelText('addEntry.burgerLabel')).toHaveValue('Classic');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.getByLabelText('addEntry.locationCity')).toHaveValue('');
    expect(screen.getByLabelText('addEntry.locationCountry')).toHaveValue('');
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fillRatingAndPrice();
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.publish' }));
    await waitFor(() => expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(expect.objectContaining({
      restaurant_place_id: null, restaurant_city: null, restaurant_country_code: null,
    })));
  });

  async function addRestaurantPhoto(delivery = false) {
    renderModal();
    selectOrigin('restaurant');
    const toggle = await screen.findByRole('checkbox', { name: 'addEntry.delivery' });
    await waitFor(() => expect(toggle).toBeEnabled());
    if (delivery) fireEvent.click(toggle);
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    const gallery = screen.getByText('addEntry.choosePhoto').closest('label');
    fireEvent.change(gallery?.querySelector('input') as Element, { target: { files: [new File(['photo'], 'burger.heic', { type: 'image/heic' })] } });
    const image = await screen.findByAltText('addEntry.cropAlt');
    Object.defineProperty(image, 'naturalWidth', { value: 800 });
    Object.defineProperty(image, 'naturalHeight', { value: 600 });
    fireEvent.load(image);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.crop' }));
    await waitFor(() => expect(screen.queryByAltText('addEntry.cropAlt')).not.toBeInTheDocument());
    clickContinue();
    await screen.findByText('addEntry.restaurantIdentityTitle');
  }

  it('prefills the locality and suggests nearby Murcia venues before a restaurant name is typed', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    supabaseMock.state.catalogRows = [{ id: 'murcia-venue', name: 'Murcia Test Burger', city: 'Murcia', country_code: 'ES', address: 'Example street', latitude: 37.99, longitude: -1.13, category: 'restaurant' }];
    await addRestaurantPhoto();
    const suggestion = await screen.findByRole('button', { name: 'Murcia Test Burger · Example street · Murcia' });
    expect(screen.queryByLabelText('addEntry.restaurantLabel')).not.toBeInTheDocument();
    await screen.findByText(/Murcia · (ES|Spain).*addEntry.locationEstimated/);
    expect(screen.queryByLabelText('addEntry.locationCity')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.getByLabelText('addEntry.locationCity')).toHaveValue('Murcia');
    expect(screen.getByLabelText('addEntry.locationCountry')).toHaveValue('ES');
    fireEvent.click(suggestion);
    const selected = await screen.findByRole('region', { name: 'addEntry.photoRestaurantSelected' });
    expect(selected).toHaveTextContent('Murcia Test Burger');
    expect(selected).toHaveTextContent('Example street');
    expect(screen.queryByLabelText('addEntry.restaurantLabel')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.photoRestaurantChange' }));
    expect(await screen.findByRole('button', { name: 'Murcia Test Burger · Example street · Murcia' })).toBeInTheDocument();
  });

  it('shows burger and fast-food places first in photo suggestions, with other restaurants still selectable', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    const venue = { city: 'Murcia', country_code: 'ES', address: 'Example street', longitude: -1.13 };
    supabaseMock.state.catalogRows = [
      { ...venue, id: 'general', name: 'General Restaurant', latitude: 37.99, category: 'restaurant' },
      { ...venue, id: 'fast', name: 'Fast Food', latitude: 37.991, category: 'fast_food_restaurant' },
      { ...venue, id: 'burger', name: 'Burger Restaurant', latitude: 37.992, category: 'burger_restaurant' },
    ];
    await addRestaurantPhoto();
    const list = await screen.findByRole('list', { name: 'addEntry.nearbyRestaurants' });
    expect(Array.from(list.querySelectorAll('button')).map(button => button.getAttribute('aria-label'))).toEqual([
      'Burger Restaurant · Example street · Murcia',
      'Fast Food · Example street · Murcia',
      'General Restaurant · Example street · Murcia',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'General Restaurant · Example street · Murcia' }));
    expect(await screen.findByRole('region', { name: 'addEntry.photoRestaurantSelected' })).toHaveTextContent('General Restaurant');
  });

  it('can dismiss the photo estimate and keep the location empty', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    supabaseMock.state.catalogRows = [{ id: 'murcia-venue', name: 'Murcia Test Burger', city: 'Murcia', country_code: 'ES', address: 'Example street', latitude: 37.99, longitude: -1.13, category: 'restaurant' }];
    await addRestaurantPhoto();
    await screen.findByText(/Murcia · (ES|Spain).*addEntry.locationEstimated/);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.dismissPhotoLocation' }));
    expect(screen.queryByRole('list', { name: 'addEntry.nearbyRestaurants' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('addEntry.restaurantLabel')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.getByLabelText('addEntry.locationCity')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.photoNearbyRestore' }));
    expect(await screen.findByRole('button', { name: 'Murcia Test Burger · Example street · Murcia' })).toBeInTheDocument();
    expect(screen.queryByLabelText('addEntry.restaurantLabel')).not.toBeInTheDocument();
  });

  it('shows three photo venues, expands the remaining ones, and keeps the map available', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    supabaseMock.state.catalogRows = Array.from({ length: 6 }, (_, index) => ({
      id: 'venue-' + index, name: 'Burger ' + index, city: 'Murcia', country_code: 'ES',
      address: 'Example street ' + index, latitude: 37.99 + index * 0.0001, longitude: -1.13, category: 'burger_restaurant',
    }));
    await addRestaurantPhoto();
    const list = await screen.findByRole('list', { name: 'addEntry.nearbyRestaurants' });
    expect(list.querySelectorAll('button')).toHaveLength(3);
    const more = screen.getByRole('button', { name: 'addEntry.photoNearbyMore' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(list.querySelectorAll('button')).toHaveLength(6);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.photoNearbyLess' }));
    expect(list.querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.mapOpen' }));
    expect(await screen.findByTestId('restaurant-map')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm branch' }));
    expect(await screen.findByRole('region', { name: 'addEntry.photoRestaurantSelected' })).toHaveTextContent('Hundred Burgers');
    expect(screen.queryByLabelText('addEntry.restaurantLabel')).not.toBeInTheDocument();
  });

  it('shows required-field feedback in the photo selector when continuing without a restaurant', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    supabaseMock.state.catalogRows = [{ id: 'murcia-venue', name: 'Murcia Test Burger', city: 'Murcia', country_code: 'ES', address: 'Example street', latitude: 37.99, longitude: -1.13, category: 'restaurant' }];
    await addRestaurantPhoto();
    await screen.findByRole('list', { name: 'addEntry.nearbyRestaurants' });
    clickContinue();
    expect(await screen.findByText('addEntry.errors.restaurantRequired')).toBeInTheDocument();
    expect(screen.queryByLabelText('addEntry.restaurantLabel')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.dismissPhotoLocation' }));
    expect(screen.getByLabelText(/^addEntry\.restaurantLabel/)).toBeInTheDocument();
  });

  it('explains that a photo without valid GPS has no automatic location', async () => {
    supabaseMock.state.visitEnabled = true;
    await addRestaurantPhoto();
    expect(screen.queryByText('addEntry.photoNoGps')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
    expect(screen.getByText('addEntry.photoNoGps')).toBeInTheDocument();
    expect(screen.queryByText('addEntry.nearbyRestaurants')).not.toBeInTheDocument();
  });

  it('offers the unfiltered original-file picker for Android browser restaurant photos', async () => {
    supabaseMock.state.visitEnabled = true;
    nativePhotoMock.isAndroidPhotoDevice.mockReturnValue(true);
    try {
      renderModal();
      selectOrigin('restaurant');
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'addEntry.delivery' })).toBeEnabled());
      clickContinue();
      const originalLabel = (await screen.findByText('addEntry.chooseOriginalPhoto')).closest('label');
      expect(originalLabel?.querySelector('input')).not.toHaveAttribute('accept');
      expect(nativePhotoMock.pickNativeRestaurantPhoto).not.toHaveBeenCalled();
    } finally { nativePhotoMock.isAndroidPhotoDevice.mockReturnValue(false); }
  });

  it('opens the native picker only for the eligible restaurant gallery action', async () => {
    supabaseMock.state.visitEnabled = true;
    nativePhotoMock.isNativeAndroidPhotoPicker.mockReturnValue(true);
    nativePhotoMock.pickNativeRestaurantPhoto.mockResolvedValue(null);
    try {
      renderModal();
      expect(nativePhotoMock.pickNativeRestaurantPhoto).not.toHaveBeenCalled();
      selectOrigin('restaurant');
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'addEntry.delivery' })).toBeEnabled());
      clickContinue();
      fireEvent.click(await screen.findByRole('button', { name: 'addEntry.choosePhoto' }));
      await waitFor(() => expect(nativePhotoMock.pickNativeRestaurantPhoto).toHaveBeenCalledWith('u1', false));
    } finally { nativePhotoMock.isNativeAndroidPhotoPicker.mockReturnValue(false); }
  });

  it('does not read GPS or claim it is missing when the account opted out', async () => {
    supabaseMock.state.visitEnabled = true;
    setPhotoLocationPreference('u1', 'disabled');
    try {
      await addRestaurantPhoto();
      expect(photoGpsMock).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'addEntry.locationOptional' }));
      expect(screen.queryByText('addEntry.photoNoGps')).not.toBeInTheDocument();
      expect(screen.getByLabelText('addEntry.locationCity')).toBeInTheDocument();
    } finally { act(() => setPhotoLocationPreference('u1', 'ask')); }
  });

  it('does not read the delivery photo GPS', async () => {
    supabaseMock.state.visitEnabled = true;
    photoGpsMock.mockResolvedValue({ latitude: 37.99, longitude: -1.13 });
    await addRestaurantPhoto(true);
    expect(photoGpsMock).not.toHaveBeenCalled();
    expect(screen.queryByText('addEntry.nearbyRestaurants')).not.toBeInTheDocument();
  });

  it('no renderiza cuando está cerrado', () => {
    renderModal({ open: false });
    expect(
      screen.queryByText('addEntry.steps.1.title'),
    ).not.toBeInTheDocument();
  });

  it('empieza en el paso de tipo y no avanza sin elegirlo', () => {
    renderModal();
    expect(screen.getByText('addEntry.steps.1.title')).toBeInTheDocument();
    clickContinue();
    expect(screen.getByText('addEntry.errors.originRequired')).toBeInTheDocument();
    expect(screen.getByText('addEntry.steps.1.title')).toBeInTheDocument();
  });

  it('bloquea el paso de valoración si faltan nota y precio', async () => {
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    clickContinue();
    await screen.findByText('addEntry.homemadeIdentityTitle');
    fireEvent.change(document.getElementById('bw-ingredients')!, {
      target: { value: 'Cheddar' },
    });
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    clickContinue();
    expect(
      await screen.findByText('addEntry.errors.ratingRequired'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('addEntry.errors.priceRequired'),
    ).toBeInTheDocument();
    expect(screen.getByText('addEntry.steps.4.title')).toBeInTheDocument();
  });

  it('permite omitir la foto y conserva los datos al volver', async () => {
    renderModal();
    await goToRestaurantIdentity();
    await selectRestaurantAndFillBurger();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.back' }));
    expect(screen.getByText('addEntry.steps.2.title')).toBeInTheDocument();
    clickContinue();
    await screen.findByText('addEntry.restaurantIdentityTitle');
    expect(document.getElementById('bw-restaurant')).toHaveValue(
      'Hundred',
    );
    expect(document.getElementById('bw-burger-name')).toHaveValue(
      'Classic',
    );
  });

  it('abre el selector de archivos al pulsar la tarjeta de foto vacía', async () => {
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');

    const fileInput = document.getElementById(
      'bw-photo-card-input',
    ) as HTMLInputElement;
    const inputClickSpy = vi.spyOn(fileInput, 'click');

    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.choosePhoto' }),
    );

    expect(inputClickSpy).toHaveBeenCalledOnce();
  });

  it('recorta las extras una a una y guarda en el borrador solo las que se conservan', async () => {
    const { container } = renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');

    const choose = container.ownerDocument.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    const datetime = document.querySelector<HTMLInputElement>('#bw-datetime')!.value;
    const files = ['fries.jpg', 'drink.jpg', 'dessert.jpg']
      .map((name) => new File(['photo'], name, { type: 'image/jpeg' }));
    const cropCurrentPhoto = async () => {
      const image = await screen.findByAltText('addEntry.cropAlt');
      Object.defineProperty(image, 'naturalWidth', { value: 800 });
      Object.defineProperty(image, 'naturalHeight', { value: 600 });
      fireEvent.load(image);
      fireEvent.click(screen.getByRole('button', { name: 'addEntry.crop' }));
    };

    fireEvent.change(choose, { target: { files } });
    await cropCurrentPhoto();
    const skip = await screen.findByRole('button', { name: 'addEntry.skipExtraPhoto' });
    await waitFor(() => expect(preparePhotoForCropMock).toHaveBeenLastCalledWith(files[1]));
    await waitFor(() => expect(skip).toBeEnabled());
    fireEvent.click(skip);
    await waitFor(() => expect(preparePhotoForCropMock).toHaveBeenLastCalledWith(files[2]));
    await cropCurrentPhoto();
    await waitFor(() => expect(screen.queryByAltText('addEntry.cropAlt')).not.toBeInTheDocument());
    expect(cropImageMock.mock.calls.map(([file]) => (file as File).name)).toEqual([
      'fries.jpg',
      'dessert.jpg',
    ]);
    for (const [, area] of cropImageMock.mock.calls) {
      expect(area).toMatchObject({ x: 40, y: 30, width: 720, height: 540 });
    }
    expect(document.getElementById('bw-datetime')).toHaveValue(datetime);

    const removals = await screen.findAllByRole('button', { name: 'addEntry.removeExtraPhoto' });
    expect(removals).toHaveLength(2);
    fireEvent.click(removals[0]);
    expect(screen.getAllByRole('button', { name: 'addEntry.removeExtraPhoto' })).toHaveLength(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(await screen.findByRole('button', { name: 'addEntry.draft.save' }));
    await waitFor(() => expect(entryDraftMock.upsert).toHaveBeenCalledWith(expect.objectContaining({
      photo_url: null,
      extra_photo_paths: [expect.stringMatching(/^u1\/[-0-9a-f]+\.jpg$/)],
    })));
    expect(supabaseMock.state.storageUpload).toHaveBeenCalledTimes(1);
  });

  it('publica el flujo de restaurante sin control de visibilidad', async () => {
    const onSaved = vi.fn();
    renderModal({ onSaved });
    await goToRestaurantRating();
    fillRatingAndPrice();
    clickContinue();

    expect(
      await screen.findByText('addEntry.steps.5.title'),
    ).toBeInTheDocument();
    expect(supabaseMock.state.entriesInsert).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText('Hundred')).toBeInTheDocument();
    expect(screen.queryByText(/visibility/i)).not.toBeInTheDocument();
    const scrollRegion = document.querySelector('.bw-wizard-fields');
    expect(scrollRegion).toContainElement(screen.getByText('Hundred'));
    expect(scrollRegion).not.toContainElement(
      screen.getByRole('button', { name: 'addEntry.publish' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.publish' }),
    );

    await waitFor(() =>
      expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u1',
          restaurant_id: 'r1',
          burger_origin: 'restaurant',
          photo_url: null,
        }),
      ),
    );
    const payload = supabaseMock.state.entriesInsert.mock.calls.at(-1)?.[0];
    expect(payload).not.toHaveProperty('visibility');
    expect(entryDraftMock.deleteDraft).toHaveBeenCalledWith('u1');
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('publica el flujo casero con ingredientes y sin nombre de burger', async () => {
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    clickContinue();
    expect(
      await screen.findByText('addEntry.homemadeIdentityTitle'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('addEntry.burgerLabel')).not.toBeInTheDocument();
    fireEvent.change(document.getElementById('bw-ingredients')!, {
      target: { value: 'Smash, cheddar y bacon' },
    });
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.score 4.5' }),
    );
    fireEvent.change(screen.getByLabelText('addEntry.homemadePriceLabel'), {
      target: { value: '6.5' },
    });
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.publish' }),
    );

    await waitFor(() =>
      expect(supabaseMock.state.entriesInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          restaurant_id: null,
          burger_id: null,
          burger_origin: 'homemade',
          homemade_ingredients: 'Smash, cheddar y bacon',
        }),
      ),
    );
  });

  it('usa la fecha EXIF de una foto después de recortarla', async () => {
    photoMetadataMock.mockResolvedValue('2026-03-04T12:30');
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');

    const galleryLabel = screen
      .getByText('addEntry.choosePhoto')
      .closest('label');
    const file = new File(['photo'], 'burger.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(galleryLabel?.querySelector('input') as Element, {
      target: { files: [file] },
    });

    const cropImage = await screen.findByAltText('addEntry.cropAlt');
    Object.defineProperty(cropImage, 'naturalWidth', { value: 800 });
    Object.defineProperty(cropImage, 'naturalHeight', { value: 600 });
    fireEvent.load(cropImage);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.crop' }));
    await waitFor(() => expect(compressImageMock).toHaveBeenCalled());
    expect(document.getElementById('bw-datetime')).toHaveValue(
      '2026-03-04T12:30',
    );

    clickContinue();
    await screen.findByText('addEntry.homemadeIdentityTitle');
    fireEvent.change(document.getElementById('bw-ingredients')!, {
      target: { value: 'Cheddar y cebolla' },
    });
    clickContinue();
    await screen.findByText('addEntry.steps.4.title');
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.score 4.5' }),
    );
    fireEvent.change(screen.getByLabelText('addEntry.homemadePriceLabel'), {
      target: { value: '5' },
    });
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    expect(document.getElementById('bw-datetime')).not.toBeInTheDocument();
    expect(supabaseMock.state.storageUpload).not.toHaveBeenCalled();
  });

  it('muestra un loader desde la seleccion hasta que la foto carga y bloquea otra seleccion', async () => {
    let finishPreparation: (file: File) => void = () => undefined;
    preparePhotoForCropMock.mockImplementationOnce(() => new Promise<File>((resolve) => {
      finishPreparation = resolve;
    }));
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');

    const picker = document.querySelector<HTMLInputElement>('#bw-photo-card-input')!;
    const photo = new File(['photo'], 'burger.jpg', { type: 'image/jpeg' });
    const loading = () => screen.queryByRole('status', { name: 'addEntry.processingPhoto' });
    fireEvent.change(picker, { target: { files: [photo] } });
    expect(loading()).toBeInTheDocument();
    expect(picker).toBeDisabled();
    const prepareCalls = preparePhotoForCropMock.mock.calls.length;
    fireEvent.change(picker, { target: { files: [new File(['extra'], 'duplicate.jpg')] } });
    expect(preparePhotoForCropMock).toHaveBeenCalledTimes(prepareCalls);

    await act(async () => finishPreparation(photo));
    const image = await screen.findByAltText('addEntry.cropAlt');
    expect(loading()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addEntry.crop' })).toBeDisabled();
    Object.defineProperty(image, 'naturalWidth', { value: 800 });
    Object.defineProperty(image, 'naturalHeight', { value: 600 });
    fireEvent.load(image);
    expect(loading()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addEntry.crop' })).toBeEnabled();
  });

  it('cierra el recortador y muestra un error si la foto no carga', async () => {
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');

    const galleryLabel = screen
      .getByText('addEntry.choosePhoto')
      .closest('label');
    fireEvent.change(galleryLabel?.querySelector('input') as Element, {
      target: {
        files: [
          new File(['invalid'], 'burger.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    const cropImage = await screen.findByAltText('addEntry.cropAlt');
    fireEvent.error(cropImage);

    expect(
      await screen.findByText('addEntry.errors.photoProcess'),
    ).toBeInTheDocument();
    expect(
      screen.queryByAltText('addEntry.cropAlt'),
    ).not.toBeInTheDocument();
    expect(galleryLabel?.querySelector('input')).toBeEnabled();
  });

  it('actualiza una fecha modificada al añadir una foto con EXIF en creación', async () => {
    photoMetadataMock.mockResolvedValue('2026-03-04T12:30');
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    fireEvent.change(document.getElementById('bw-datetime')!, {
      target: { value: '2026-04-02T18:45' },
    });

    const galleryLabel = screen
      .getByText('addEntry.choosePhoto')
      .closest('label');
    fireEvent.change(galleryLabel?.querySelector('input') as Element, {
      target: {
        files: [
          new File(['new-photo'], 'new.jpg', { type: 'image/jpeg' }),
        ],
      },
    });
    const cropImage = await screen.findByAltText('addEntry.cropAlt');
    Object.defineProperty(cropImage, 'naturalWidth', { value: 800 });
    Object.defineProperty(cropImage, 'naturalHeight', { value: 600 });
    fireEvent.load(cropImage);
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.crop' }));
    await waitFor(() => expect(compressImageMock).toHaveBeenCalled());

    expect(document.getElementById('bw-datetime')).toHaveValue(
      '2026-03-04T12:30',
    );
  });

  it('rechaza fechas futuras y anteriores al mínimo', async () => {
    renderModal({ mode: 'edit', entry: restaurantEntry });

    fireEvent.change(document.getElementById('bw-datetime')!, {
      target: { value: formatLocalDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.save' }));
    expect(
      await screen.findByText('No puedes registrar fechas futuras.'),
    ).toBeInTheDocument();
    expect(screen.getByText('addEntry.titleEdit')).toBeInTheDocument();

    fireEvent.change(document.getElementById('bw-datetime')!, {
      target: { value: '2025-12-31T23:59' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.save' }));
    expect(
      await screen.findByText('La fecha minima es el 1 de enero de 2026.'),
    ).toBeInTheDocument();
    expect(supabaseMock.state.entriesUpdate).not.toHaveBeenCalled();
  });

  it('guarda cambios en edición sin crear una entrada nueva', async () => {
    const onSaved = vi.fn();
    renderModal({
      mode: 'edit',
      entry: restaurantEntry,
      onSaved,
    });
    fireEvent.change(document.getElementById('bw-notes')!, {
      target: { value: 'Muy buena' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.save' }),
    );

    await waitFor(() =>
      expect(supabaseMock.state.entriesUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ additional_notes: 'Muy buena' }),
      ),
    );
    expect(supabaseMock.state.entriesInsert).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('abre la revisión y crea un restaurante antes de continuar', async () => {
    renderModal();
    await goToRestaurantIdentity();
    fireEvent.change(screen.getByLabelText('addEntry.restaurantLabel'), {
      target: { value: 'Nuevo Local' },
    });
    fireEvent.change(document.getElementById('bw-burger-name')!, {
      target: { value: 'Classic' },
    });
    clickContinue();

    expect(
      await screen.findByText('addEntry.reviewRestaurantTitle'),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'addEntry.reviewRestaurantCreate',
      }),
    );
    await waitFor(() =>
      expect(screen.getByText('addEntry.steps.4.title')).toBeInTheDocument(),
    );
    expect(supabaseMock.state.restaurantsUpsert).not.toHaveBeenCalled();
    fillRatingAndPrice();
    clickContinue();
    await screen.findByText('addEntry.steps.5.title');
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.publish' }),
    );
    await waitFor(() =>
      expect(supabaseMock.state.restaurantsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Nuevo Local' }),
        { onConflict: 'name_normalized', ignoreDuplicates: true },
      ),
    );
  });

  it('mantiene las acciones fuera del contenido desplazable de la revisión', async () => {
    supabaseMock.state.restaurantRows = Array.from({ length: 8 }, (_, index) => ({
      id: `restaurant-${index}`,
      name: `Restaurante sugerido ${index + 1}`,
    }));
    renderModal();
    await goToRestaurantIdentity();
    fireEvent.change(screen.getByLabelText('addEntry.restaurantLabel'), {
      target: { value: 'Nuevo Local' },
    });
    fireEvent.change(document.getElementById('bw-burger-name')!, {
      target: { value: 'Classic' },
    });
    clickContinue();

    await screen.findByText('addEntry.reviewRestaurantTitle');
    const review = document.querySelector('.bw-restaurant-review');
    const scrollableContent = review?.querySelector(
      '.bw-restaurant-review-content',
    );
    const actions = review?.querySelector('.bw-modal-actions');
    const createButton = screen.getByRole('button', {
      name: 'addEntry.reviewRestaurantCreate',
    });

    expect(scrollableContent).toContainElement(
      screen.getByRole('button', { name: 'Restaurante sugerido 8' }),
    );
    expect(scrollableContent).not.toContainElement(createButton);
    expect(actions).toContainElement(createButton);
  });

  it('pide confirmación al cambiar de tipo con datos incompatibles', async () => {
    renderModal();
    await goToRestaurantIdentity();
    await selectRestaurantAndFillBurger();
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.back' }));
    fireEvent.click(screen.getByRole('button', { name: 'addEntry.back' }));
    selectOrigin('homemade');

    expect(
      screen.getByText('addEntry.changeTypeConfirm.title'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(
      screen.getByRole('radio', { name: /addEntry.restaurant/ }),
    ).toHaveAttribute('aria-checked', 'true');

    selectOrigin('homemade');
    fireEvent.click(
      screen.getByRole('button', {
        name: 'addEntry.changeTypeConfirm.confirm',
      }),
    );
    expect(
      screen.getByRole('radio', { name: /addEntry.homemade/ }),
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('cierra directamente por backdrop sin cambios', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.mouseDown(document.querySelector('.bw-modal-backdrop')!);
    act(() => vi.advanceTimersByTime(300));
    expect(onClose).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('permite guardar como borrador al salir de una creación', async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    renderModal({ onClose });
    selectOrigin('homemade');
    fireEvent.click(
      screen.getByRole('button', { name: 'common.close' }),
    );

    expect(screen.getByText('addEntry.draft.exitTitle')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'addEntry.exitConfirm.keepEditing',
      }),
    );
    expect(
      screen.getByRole('radio', { name: /addEntry.homemade/ }),
    ).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('addEntry.draft.exitTitle')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.draft.save' }),
    );
    await act(async () => Promise.resolve());
    expect(entryDraftMock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'u1',
        current_step: 1,
        burger_origin: 'homemade',
      }),
    );
    act(() => vi.advanceTimersByTime(300));
    expect(onClose).toHaveBeenCalledOnce();
    expect(supabaseMock.state.storageUpload).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('guarda automáticamente al haber superado el paso de la foto', async () => {
    renderModal();
    selectOrigin('homemade');
    clickContinue();
    await screen.findByText('addEntry.steps.2.title');
    clickContinue();
    await screen.findByText('addEntry.homemadeIdentityTitle');

    await waitFor(
      () =>
        expect(entryDraftMock.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: 'u1',
            current_step: 3,
            burger_origin: 'homemade',
          }),
        ),
      { timeout: 1500 },
    );
  });

  it('ofrece continuar el borrador y recupera todos sus datos', async () => {
    entryDraftMock.load.mockResolvedValue(savedDraft);
    renderModal();

    expect(
      await screen.findByText('addEntry.draft.resumeTitle'),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.draft.continue' }),
    );

    expect(
      screen.getByText('addEntry.homemadeIdentityTitle'),
    ).toBeInTheDocument();
    expect(document.getElementById('bw-ingredients')).toHaveValue(
      'Cheddar y cebolla',
    );
    expect(entryDraftMock.deleteDraft).not.toHaveBeenCalled();
  });

  it('descarta el borrador si decide empezar de nuevo', async () => {
    entryDraftMock.load.mockResolvedValue(savedDraft);
    renderModal();
    await screen.findByText('addEntry.draft.resumeTitle');

    fireEvent.click(
      screen.getByRole('button', { name: 'addEntry.draft.startNew' }),
    );

    await waitFor(() =>
      expect(entryDraftMock.deleteDraft).toHaveBeenCalledWith('u1'),
    );
    expect(entryDraftMock.deletePhoto).toHaveBeenCalledWith(
      'u1/drafts/burger.jpg',
    );
    expect(screen.getByText('addEntry.steps.1.title')).toBeInTheDocument();
  });

  it('en edición no avisa sin cambios y sí después de modificar', () => {
    vi.useFakeTimers();
    const firstClose = vi.fn();
    const first = renderModal({
      mode: 'edit',
      entry: restaurantEntry,
      onClose: firstClose,
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'common.close' }),
    );
    act(() => vi.advanceTimersByTime(300));
    expect(firstClose).toHaveBeenCalledOnce();
    first.unmount();

    const secondClose = vi.fn();
    renderModal({
      mode: 'edit',
      entry: restaurantEntry,
      onClose: secondClose,
    });
    selectOrigin('homemade');
    fireEvent.click(
      screen.getByRole('button', { name: 'common.close' }),
    );
    expect(
      screen.getByText('addEntry.exitConfirm.title'),
    ).toBeInTheDocument();
    expect(secondClose).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
