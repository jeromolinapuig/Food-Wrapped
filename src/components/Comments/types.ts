export type CommentMode = 'preview' | 'full' | 'none';

export type CommentMention = { userId: string; username: string; token: string };

export type EntryComment = {
  id: string;
  entryId: string;
  userId: string;
  body: string;
  mentions?: CommentMention[];
  replyToCommentId?: string | null;
  createdAt: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  avatarFrame: 'gold' | 'silver' | 'bronze' | null;
};

export type SupabaseCommentRow = {
  id: string;
  entry_id: string;
  user_id: string;
  body: string | null;
  mentions?: CommentMention[];
  reply_to_comment_id?: string | null;
  created_at: string;
};
