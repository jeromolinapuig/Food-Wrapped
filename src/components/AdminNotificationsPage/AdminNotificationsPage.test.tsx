import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminNotificationsPage } from './AdminNotificationsPage';

const { pushMocks, supabaseMock } = vi.hoisted(() => ({
  pushMocks: {
    getCurrentPushSubscription: vi.fn(),
    subscribeToPushNotifications: vi.fn(),
    syncCurrentPushSubscription: vi.fn(),
  },
  supabaseMock: {
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock('../../lib/pushNotifications', () => pushMocks);
vi.mock('../../lib/supabaseClient', () => ({ supabase: supabaseMock }));
vi.mock('@mui/icons-material', () => ({
  Edit: () => null,
  NotificationsActive: () => null,
  Schedule: () => null,
  Send: () => null,
}));

const session = {
  user: { id: 'admin-1', email: 'admin@example.com' },
};

const scheduledCampaign = {
  id: 'campaign-1',
  title: 'Novedad',
  body: 'Ya puedes consultar tu resumen.',
  target_url: '/feed',
  scheduled_for_local: '2099-07-20T20:00:00',
  delivery_mode: 'scheduled',
  status: 'scheduled',
  created_at: '2099-07-14T10:00:00Z',
  queued_count: 4,
  sent_count: 0,
  failed_count: 0,
  skipped_count: 0,
  can_edit: true,
  default_language: 'es',
  translations: {},
  fallback_to_default: true,
};

describe('AdminNotificationsPage', () => {
  beforeEach(() => {
    pushMocks.syncCurrentPushSubscription.mockResolvedValue(null);
    pushMocks.getCurrentPushSubscription.mockResolvedValue({ endpoint: 'admin-endpoint' });
    pushMocks.subscribeToPushNotifications.mockResolvedValue({ endpoint: 'admin-endpoint' });
    supabaseMock.functions.invoke.mockImplementation(async (functionName: string) => ({
      data: functionName === 'send-admin-push-now'
        ? { sent: 3, skipped: 1, failed: 0 }
        : { sent: true },
      error: null,
    }));
    supabaseMock.rpc.mockImplementation(async (functionName: string) => {
      if (functionName === 'admin_list_notification_campaigns_localized') {
        return { data: [scheduledCampaign], error: null };
      }
      return { data: null, error: null };
    });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  it('schedules a custom notification in device-local time', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);

    const message = await screen.findByLabelText('Mensaje');
    await user.type(message, 'Nueva campaña disponible');
    await user.clear(screen.getByLabelText('Fecha y hora local'));
    await user.type(screen.getByLabelText('Fecha y hora local'), '2099-08-01T20:00');
    await user.click(screen.getByRole('button', { name: 'Programar notificación' }));

    await waitFor(() => {
      expect(supabaseMock.rpc).toHaveBeenCalledWith('admin_create_notification_campaign_localized', {
        p_default_language: 'es',
        p_translations: {},
        p_fallback_to_default: true,
        p_title: 'Burger Wrapped',
        p_body: 'Nueva campaña disponible',
        p_target_url: '/',
        p_scheduled_for_local: '2099-08-01T20:00:00',
      });
    });
  });

  it('offers typed app destinations and schedules the add-entry action', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);

    const target = await screen.findByRole('combobox', { name: 'Ruta al abrir' });
    expect(within(target).getByRole('option', { name: 'Añadir una burger' })).toHaveValue('/?action=add-entry');
    await user.selectOptions(target, '/?action=add-entry');
    await user.type(screen.getByLabelText('Mensaje'), 'Vamos, registra tu burger de hoy');
    await user.clear(screen.getByLabelText('Fecha y hora local'));
    await user.type(screen.getByLabelText('Fecha y hora local'), '2099-08-01T20:00');
    await user.click(screen.getByRole('button', { name: 'Programar notificación' }));

    await waitFor(() => {
      expect(supabaseMock.rpc).toHaveBeenCalledWith('admin_create_notification_campaign_localized', {
        p_default_language: 'es',
        p_translations: {},
        p_fallback_to_default: true,
        p_title: 'Burger Wrapped',
        p_body: 'Vamos, registra tu burger de hoy',
        p_target_url: '/?action=add-entry',
        p_scheduled_for_local: '2099-08-01T20:00:00',
      });
    });
  });

  it('previews the current form only on the admin device', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);

    await user.type(await screen.findByLabelText('Mensaje'), 'Mensaje de prueba');
    await user.click(await screen.findByRole('button', { name: 'Probar en este dispositivo' }));

    expect(supabaseMock.functions.invoke).toHaveBeenCalledWith('preview-admin-push', {
      body: {
        endpoint: 'admin-endpoint',
        title: 'Burger Wrapped',
        body: 'Mensaje de prueba',
        targetUrl: '/',
      },
    });
    expect(await screen.findByText('Prueba enviada a este dispositivo.')).toBeInTheDocument();
  });

  it('sends an immediate notification after explicit confirmation', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);

    const modeSelector = await screen.findByRole('group', { name: 'Tipo de envío' });
    await user.click(within(modeSelector).getByRole('button', { name: 'Enviar ahora' }));
    await user.type(screen.getByLabelText('Mensaje'), 'Aviso inmediato');

    const sendButtons = screen.getAllByRole('button', { name: 'Enviar ahora' });
    await user.click(sendButtons[sendButtons.length - 1]);
    const confirmationTitle = await screen.findByText('Enviar notificación ahora');
    const confirmation = confirmationTitle.closest('.bw-confirm-modal');
    expect(confirmation).not.toBeNull();
    await user.click(within(confirmation as HTMLElement).getByRole('button', { name: 'Enviar ahora' }));

    expect(supabaseMock.functions.invoke).toHaveBeenCalledWith('send-admin-push-now', {
      body: {
        title: 'Burger Wrapped',
        body: 'Aviso inmediato',
        defaultLanguage: 'es',
        translations: {},
        fallbackToDefault: true,
        targetUrl: '/',
      },
    });
    expect(await screen.findByText('Envío iniciado: 3 enviadas, 1 omitidas y 0 fallidas.')).toBeInTheDocument();
  });

  it('loads a future campaign into the editor and saves its changes', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);

    await user.click(await screen.findByRole('button', { name: 'Editar Novedad' }));
    const message = screen.getByLabelText('Mensaje');
    await user.clear(message);
    await user.type(message, 'Resumen actualizado');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(supabaseMock.rpc).toHaveBeenCalledWith('admin_update_notification_campaign_localized', {
        p_campaign_id: 'campaign-1',
        p_default_language: 'es',
        p_translations: {},
        p_fallback_to_default: true,
        p_title: 'Novedad',
        p_body: 'Resumen actualizado',
        p_target_url: '/feed',
        p_scheduled_for_local: '2099-07-20T20:00:00',
      });
    });
  });
  it('schedules selected translations, optionally excludes other languages and previews the selected text', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);
    await user.type(await screen.findByLabelText('Mensaje'), 'Nueva burger');
    await user.selectOptions(screen.getByLabelText('Añadir idioma'), 'en');
    await user.type(screen.getByLabelText('Mensaje · English'), 'New burger');
    await user.selectOptions(screen.getByLabelText('Idioma de prueba'), 'en');
    await user.click(screen.getByRole('button', { name: 'Probar en este dispositivo' }));
    expect(supabaseMock.functions.invoke).toHaveBeenCalledWith('preview-admin-push', {
      body: { endpoint: 'admin-endpoint', title: 'Burger Wrapped', body: 'New burger', targetUrl: '/' },
    });
    await user.click(screen.getByLabelText('Enviar el idioma principal a usuarios sin traducción'));
    await user.clear(screen.getByLabelText('Fecha y hora local'));
    await user.type(screen.getByLabelText('Fecha y hora local'), '2099-08-01T20:00');
    await user.click(screen.getByRole('button', { name: 'Programar notificación' }));
    await waitFor(() => expect(supabaseMock.rpc).toHaveBeenCalledWith('admin_create_notification_campaign_localized', {
      p_title: 'Burger Wrapped', p_body: 'Nueva burger', p_target_url: '/',
      p_scheduled_for_local: '2099-08-01T20:00:00', p_default_language: 'es',
      p_translations: { en: { title: 'Burger Wrapped', body: 'New burger' } }, p_fallback_to_default: false,
    }));
  });

  it('rejects incomplete translations before sending and allows removing them', async () => {
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);
    await user.type(await screen.findByLabelText('Mensaje'), 'Nueva burger');
    await user.selectOptions(screen.getByLabelText('Añadir idioma'), 'fr');
    await user.click(screen.getByRole('button', { name: 'Programar notificación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Completa el título y el mensaje de Français');
    await user.click(screen.getByRole('button', { name: 'Quitar Français' }));
    expect(screen.queryByLabelText('Mensaje · Français')).not.toBeInTheDocument();
  });

  it('reloads and edits stored translations', async () => {
    supabaseMock.rpc.mockImplementation(async (name: string) => ({
      data: name === 'admin_list_notification_campaigns_localized' ? [{
        ...scheduledCampaign, translations: { en: { title: 'News', body: 'Your recap is ready' } },
        fallback_to_default: false,
      }] : null, error: null,
    }));
    const user = userEvent.setup();
    render(<AdminNotificationsPage session={session as never} />);
    await user.click(await screen.findByRole('button', { name: 'Editar Novedad' }));
    expect(screen.getByLabelText('Título · English')).toHaveValue('News');
    expect(screen.getByLabelText('Mensaje · English')).toHaveValue('Your recap is ready');
    expect(screen.getByLabelText('Enviar el idioma principal a usuarios sin traducción')).not.toBeChecked();
  });

});
