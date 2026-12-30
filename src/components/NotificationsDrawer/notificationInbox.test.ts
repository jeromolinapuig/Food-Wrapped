import { describe, expect, it } from 'vitest';
import { formatNotificationDate, groupNotifications, unreadIds, type InboxSnapshot, type NotificationRow } from './notificationInbox';
import { notificationTarget } from '../../../supabase/functions/_shared/commentNotification';

const row = (id: string, type: NotificationRow['type'], comment: string | null = null): NotificationRow => ({
  id,type,actor_id:'actor',entry_id:'post',group_id:null,invitation_id:null,comment_id:comment,created_at:'2026-12-30T09:00:00Z',read_at:null,
});
describe('notification inbox', () => {
  it('groups likes but keeps each reference independently navigable', () => {
    const snapshot: InboxSnapshot = {rows:[row('l1','like'),row('l2','like'),row('m1','mention','c1'),row('m2','reply','c2')],profiles:{},groups:{},pendingReadIds:['l1','m1']};
    expect(unreadIds(snapshot)).toEqual(['l2','m2']);
    const items = groupNotifications(snapshot);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({rowIds:['l1','l2'],unread:true});
    expect(items[1]).toMatchObject({commentId:'c1',unread:false});
    expect(items[2]).toMatchObject({commentId:'c2',unread:true});
  });
  it('never counts unread rows that cannot appear in the list', () => {
    const snapshot: InboxSnapshot = {rows:[
      {...row('orphan','reply','c1'),entry_id:null},
      {...row('no-actor','mention','c2'),actor_id:null},
      {...row('unsupported','like'),type:'new_type' as NotificationRow['type']},
      row('valid','reply','c3'),
    ], profiles:{},groups:{},pendingReadIds:[]};
    expect(unreadIds(snapshot)).toEqual(['valid']);
    expect(groupNotifications(snapshot).map(item=>item.id)).toEqual(['valid']);
  });
  it('uses localized dates and exact comment links', () => {
    const now = new Date(2026,11,30,12);
    expect(formatNotificationDate(new Date(2026,11,30,9).toISOString(),'es',now)).toMatch(/hoy/i);
    expect(formatNotificationDate(new Date(2026,11,29,9).toISOString(),'es',now)).toMatch(/ayer/i);
    expect(formatNotificationDate('invalid','es')).toBe('');
    expect(notificationTarget(row('m','mention','c1'))).toBe('/posts/post?comment=c1');
    expect(notificationTarget(row('l','like'))).toBe('/posts/post');
  });
});
