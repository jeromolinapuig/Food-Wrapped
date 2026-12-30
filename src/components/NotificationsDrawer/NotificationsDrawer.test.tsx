import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeCacheContext } from '../../context/NativeCacheContext';
import type { NativeCache } from '../../lib/nativeCache';
import { NotificationsDrawer } from './NotificationsDrawer';
import { notifyInboxActivity, notifyInboxRefresh } from '../../lib/notificationEvents';
import type { NotificationRow, InboxSnapshot } from './notificationInbox';

type MockSupabase = {
  from: ReturnType<typeof vi.fn>;
  channel: ReturnType<typeof vi.fn>;
  removeChannel: ReturnType<typeof vi.fn>;
};

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
    channel: vi.fn(() => ({ on: () => ({ subscribe: () => ({}) }) })),
    removeChannel: vi.fn(),
  } satisfies MockSupabase,
}));

vi.mock('@mui/icons-material', () => ({
  AlternateEmail: () => null,
  ChatBubbleOutline: () => null,
  Favorite: () => null,
  GroupAdd: () => null,
  Notifications: () => null,
  PersonAdd: () => null,
}));

vi.mock('../../lib/supabaseClient', () => ({
  supabase: supabaseMock,
}));

vi.mock('../../utils/scrollLock', () => ({
  lockBodyScroll: () => () => {},
}));

const setupSupabase = () => {
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'notifications') {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({
                data: [
                  { id: 'n-like', type: 'like', actor_id: 'u-like', entry_id: 'entry-1', group_id: null, invitation_id: null, created_at: '2026-02-03T09:00:00.000Z' },
                  { id: 'n-comment', type: 'comment', actor_id: 'u-comment', entry_id: 'entry-1', group_id: null, invitation_id: null, created_at: '2026-02-02T09:00:00.000Z' },
                  { id: 'n-follow', type: 'follow', actor_id: 'u-follow', entry_id: null, group_id: null, invitation_id: null, created_at: '2026-02-01T09:00:00.000Z' },
                  { id: 'n-invite', type: 'group_invite', actor_id: 'u-inviter', entry_id: null, group_id: 'g-1', invitation_id: 'inv-1', created_at: '2026-02-02T12:00:00.000Z' },
                ],
                error: null,
              }),
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            in: () => ({ is: async () => ({ data: null, error: null }) }),
          }),
        }),
      };
    }

    if (table === 'profiles') {
      return {
        select: () => ({
          in: async () => ({
            data: [
              { id: 'u-like', username: 'liker', display_name: null },
              { id: 'u-comment', username: 'commenter', display_name: null },
              { id: 'u-follow', username: 'follower', display_name: null },
              { id: 'u-inviter', username: 'inviter', display_name: null },
            ],
            error: null,
          }),
        }),
      };
    }

    if (table === 'groups') {
      return {
        select: () => ({
          in: async () => ({
            data: [{ id: 'g-1', name: 'Group One' }],
            error: null,
          }),
        }),
      };
    }

    return {
      select: () => ({
        eq: async () => ({ data: [], error: null }),
      }),
    };
  });
};

describe('NotificationsDrawer functional flows', () => {
  beforeEach(() => {
    supabaseMock.from.mockReset();
    setupSupabase();
  });

  it('loads notifications and opens entry on like item click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onOpenEntry = vi.fn();
    const onCountChange = vi.fn();
    const onLatestChange = vi.fn();

    render(
      <NotificationsDrawer
        open
        currentUserId="user-1"
        onClose={onClose}
        onOpenEntry={onOpenEntry}
        onOpenProfile={() => {}}
        onOpenInvites={() => {}}
        onCountChange={onCountChange}
        onLatestChange={onLatestChange}
      />
    );

    const likeItem = await screen.findByRole('button', { name: /notifications.likedSingle/ });
    await user.click(likeItem);

    expect(onOpenEntry).toHaveBeenCalledWith('entry-1');
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => {
      expect(onCountChange).toHaveBeenCalledWith(4);
      expect(onLatestChange).toHaveBeenCalledWith('2026-02-03T09:00:00.000Z');
    });
  });
});

it('shows cached content immediately, queues reads offline and syncs exact IDs', async () => {
  const snapshot = { rows: [{ id:'m1',type:'mention',actor_id:'a',entry_id:'p',comment_id:'c1',created_at:'2026-12-30T09:00:00Z',read_at:null }], profiles:{a:{id:'a',username:'actor'}},groups:{},pendingReadIds:[] };
  const save = vi.fn();
  const cache = {accountId:'user-1',readNotifications:()=>snapshot,writeNotifications:save,clearNotifications:vi.fn()} as unknown as NativeCache;
  const readIds = vi.fn();
  let connected = false;
  supabaseMock.from.mockImplementation(table => table === 'notifications' ? {
    update: () => ({eq:()=>({in:(_key:string,ids:string[])=>{readIds(ids);return {is:async()=>({error:connected?null:new Error('offline')})};}})}),
    select:()=>({eq:()=>({order:()=>({limit:async()=>connected?{data:[{...snapshot.rows[0],read_at:'2026-12-30T12:00:00Z'}],error:null}:{data:null,error:new Error('offline')}})})})
  } : {select:()=>({in:async()=>({data:[snapshot.profiles.a],error:null})})});
  const navigate = vi.fn();
  const user = userEvent.setup();
  render(<NativeCacheContext.Provider value={cache}><NotificationsDrawer open currentUserId="user-1" onClose={()=>{}} onOpenEntry={navigate} onOpenProfile={()=>{}} onOpenInvites={()=>{}}/></NativeCacheContext.Provider>);
  expect(screen.getByText('notifications.mentioned')).toBeInTheDocument();
  await screen.findByText('notifications.cachedError');
  expect(save).toHaveBeenCalledWith(expect.objectContaining({pendingReadIds:['m1']}));
  connected = true;
  await act(async()=>{window.dispatchEvent(new Event('online'));});
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({pendingReadIds:[]})));
  expect(readIds).toHaveBeenCalledWith(['m1']);
  await user.click(screen.getByRole('button',{name:/notifications.mentioned/}));
  expect(navigate).toHaveBeenCalledWith('p','c1');
});

describe('cached badge and comment events', () => {
  const row = (id: string, type: NotificationRow['type'], read_at: string | null = null): NotificationRow => ({
    id, type, actor_id: 'a', entry_id:'post', group_id:null, invitation_id:null, comment_id:'comment-'+id,
    created_at:'2026-12-30T09:00:00Z', read_at,
  });
  const baseProps = {currentUserId:'user-1', onClose:()=>{}, onOpenEntry:()=>{}, onOpenProfile:()=>{}, onOpenInvites:()=>{}};
  const empty = {profiles:{},groups:{},pendingReadIds:[]};
  const mockRows = (getRows: () => Promise<{data:NotificationRow[]; error:null}>, failedContext=false) => {
    supabaseMock.from.mockImplementation(table => table === 'notifications' ? {
      select:()=>({eq:()=>({order:()=>({limit:getRows})})}),
      update:()=>({eq:()=>({in:()=>({is:async()=>({data:null,error:null})})})}),
    } : {select:()=>({in:async()=>failedContext?{data:null,error:new Error('context temporarily unavailable')}:{data:[],error:null}})});
  };

  it('does not briefly show an unread badge from stale cache while booting', async () => {
    const cached: InboxSnapshot = {...empty,rows:[row('old','mention')]};
    const cache = {accountId:'user-1', readNotifications:()=>cached, writeNotifications:vi.fn(),clearNotifications:vi.fn()} as unknown as NativeCache;
    let resolve!: (value:{data:NotificationRow[];error:null})=>void;
    mockRows(()=>new Promise(r=>{resolve=r;}));
    const onUnreadChange = vi.fn();
    render(<NativeCacheContext.Provider value={cache}><NotificationsDrawer {...baseProps} open={false} onUnreadChange={onUnreadChange}/></NativeCacheContext.Provider>);
    expect(onUnreadChange).toHaveBeenLastCalledWith(false);
    await waitFor(()=>expect(resolve).toBeTypeOf('function'));
    await act(async()=>resolve({data:[row('old','mention','2026-12-30T10:00:00Z')],error:null}));
    expect(onUnreadChange).not.toHaveBeenCalledWith(true);
  });

  it('loads real unread notifications on refresh and clears the badge on opening', async () => {
    let rows:NotificationRow[] = [];
    mockRows(async()=>({data:rows,error:null}));
    const onUnreadChange=vi.fn();
    const props={...baseProps,onUnreadChange};
    const {rerender}=render(<NotificationsDrawer {...props} open={false}/>);
    await waitFor(()=>expect(supabaseMock.from).toHaveBeenCalledWith('notifications'));
    expect(onUnreadChange).not.toHaveBeenCalledWith(true);
    rows=[row('new','reply')];
    await act(async()=>notifyInboxRefresh());
    await waitFor(()=>expect(onUnreadChange).toHaveBeenLastCalledWith(true));
    rerender(<NotificationsDrawer {...props} open/>);
    expect(onUnreadChange).toHaveBeenLastCalledWith(false);
    expect(await screen.findByText('notifications.replied')).toBeInTheDocument();
  });

  it('rechecks unread state upon returning from the background without flashing an old badge', async () => {
    let rows = [row('old','mention')];
    mockRows(async()=>({data:rows,error:null}));
    const onUnreadChange=vi.fn();
    render(<NotificationsDrawer {...baseProps} open={false} onUnreadChange={onUnreadChange}/>);
    await waitFor(()=>expect(onUnreadChange).toHaveBeenLastCalledWith(true));
    await act(async()=>notifyInboxActivity(false));
    expect(onUnreadChange).toHaveBeenLastCalledWith(false);
    rows=[row('old','mention','2026-12-30T10:00:00Z')];
    onUnreadChange.mockClear();
    await act(async()=>notifyInboxActivity(true));
    await waitFor(()=>expect(onUnreadChange).toHaveBeenLastCalledWith(false));
    expect(onUnreadChange).not.toHaveBeenCalledWith(true);
  });

  it('renders both mentions and replies, including read history, when actor lookup fails', async () => {
    mockRows(async()=>({data:[row('m','mention','2026-12-30T10:00:00Z'),row('r','reply','2026-12-30T10:00:00Z')],error:null}),true);
    const navigate=vi.fn();
    const user=userEvent.setup();
    render(<NotificationsDrawer {...baseProps} open onOpenEntry={navigate}/>);
    expect(await screen.findByText('notifications.mentioned')).toBeInTheDocument();
    expect(screen.getByText('notifications.replied')).toBeInTheDocument();
    expect(screen.queryByText('notifications.loadError')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:/notifications.mentioned/}));
    await user.click(screen.getByRole('button',{name:/notifications.replied/}));
    expect(navigate).toHaveBeenNthCalledWith(1,'post','comment-m');
    expect(navigate).toHaveBeenNthCalledWith(2,'post','comment-r');
  });
});
