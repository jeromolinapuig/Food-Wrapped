import { useEffect, useId, useRef, useState } from 'react';
import { activeMention, insertMention, mentionToken, splitMentions } from './mentions';
import { useMentionSuggestions } from './useMentionSuggestions';
import { UserReportPanel } from '../UserReportPanel/UserReportPanel';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { DeleteOutline } from '@mui/icons-material';
import { UserAvatar } from '../common/UserAvatar';
import { useTranslation } from 'react-i18next';
import type { CommentMode, EntryComment } from './types';

type EntryCommentsProps = {
  variant: 'inline' | 'card';
  entryUserId: string;
  viewerId: string | null;
  canComment?: boolean;
  canModerateComments?: boolean;
  commentMode: CommentMode;
  comments: EntryComment[];
  commentCount: number;
  isLoading: boolean;
  error: string | null;
  draft: string;
  isSubmitting: boolean;
  maxLength: number;
  onDraftChange: (value: string) => void;
  onSubmit: (replyToCommentId?: string) => void;
  onOpenProfile?: (userId: string) => void;
  focusCommentId?: string | null;
  onRequestDelete: (comment: EntryComment) => void;
};

const getPreviewCommentLimit = (comments: EntryComment[]) => {
  if (comments.length <= 2) return comments.length;
  const sample = comments.slice(0, 3);
  const totalLength = sample.reduce((sum, comment) => sum + comment.body.length, 0);
  const hasLong = sample.some((comment) => comment.body.length > 140);
  return hasLong || totalLength > 260 ? 2 : 3;
};

export function EntryComments({
  variant,
  entryUserId,
  viewerId,
  canComment = true,
  canModerateComments = false,
  commentMode,
  comments,
  commentCount,
  isLoading,
  error,
  draft,
  isSubmitting,
  maxLength,
  onDraftChange,
  onSubmit,
  onOpenProfile,
  focusCommentId,
  onRequestDelete,
}: Readonly<EntryCommentsProps>) {
  const { t, i18n } = useTranslation();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selected, setSelected] = useState(0);
  const [reply, setReply] = useState<EntryComment | null>(null);
  const active = focused && !dismissed ? activeMention(draft, caret) : null;
  const suggestions = useMentionSuggestions(variant === 'card' && canComment ? active?.query ?? null : null, viewerId);
  const highlightedIndex = Math.min(selected, Math.max(0, suggestions.length - 1));
  const selectMention = (username: string) => {
    const next = insertMention(draft, caret, username, maxLength);
    if (!next) return;
    onDraftChange(next.value);
    setDismissed(true);
    setCaret(next.caret);
    requestAnimationFrame(() => { textarea.current?.focus(); textarea.current?.setSelectionRange(next.caret, next.caret); });
  };
  const draftReply = (comment: EntryComment) => {
    setReply(comment);
    const token = mentionToken(comment.username);
    const next = token && !draft.startsWith(token + ' ') && (token.length + 1 + draft.length <= maxLength)
      ? token + ' ' + draft : draft;
    onDraftChange(next);
    setDismissed(true);
    requestAnimationFrame(() => { textarea.current?.focus(); textarea.current?.setSelectionRange(next.length, next.length); });
  };
  const cancelReply = () => {
    const token = reply && mentionToken(reply.username);
    if (token && draft.startsWith(token + ' ')) onDraftChange(draft.slice(token.length + 1));
    setReply(null);
  };
  // The parent clears its controlled draft after an asynchronous successful send.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!draft) setReply(null); }, [draft]);
  // The reply selection belongs to the previous account, not the next one.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setReply(null); }, [viewerId]);
  useEffect(() => {
    if (variant !== 'card' || !focusCommentId || !comments.some(c => c.id === focusCommentId)) return;
    const frame = requestAnimationFrame(() => document.getElementById('bw-comment-' + focusCommentId)?.scrollIntoView?.({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [variant, focusCommentId, comments]);
  const renderBody = (comment: EntryComment) => splitMentions(comment.body, comment.mentions).map((part, index) =>
    part.mention && onOpenProfile ? (
      <button key={index} type="button" className="bw-comment-mention" onClick={event => {
        event.stopPropagation();
        onOpenProfile(part.mention!.userId);
      }}>{part.text}</button>
    ) : part.mention ? (
      <a key={index} className="bw-comment-mention" href={'/users/' + encodeURIComponent(part.mention.userId)} onClick={event => event.stopPropagation()}>{part.text}</a>
    ) : <span key={index}>{part.text}</span>
  );
  const shouldShowComments =
    commentMode === 'full' || Boolean(error) || commentCount > 0;

  if (variant === 'inline' && (commentMode !== 'preview' || !shouldShowComments)) return null;
  if (variant === 'card' && (commentMode !== 'full' || !shouldShowComments)) return null;

  const previewLimit = commentMode === 'preview' ? getPreviewCommentLimit(comments) : comments.length;
  const visibleComments = commentMode === 'preview' ? comments.slice(0, previewLimit) : comments;

  if (variant === 'inline') {
    return (
      <div className="bw-comment-inline">
        <div className="bw-comment-block">
          {error && <p className="bw-helper" style={{ color: 'red' }}>{error}</p>}
          {!!visibleComments.length && (
            <div className="bw-comment-list">
              {visibleComments.map((comment) => {
                const canDelete = canModerateComments || Boolean(viewerId && (viewerId === comment.userId || viewerId === entryUserId));
                const commentName = comment.displayName || comment.username;
                const content = (
                  <>
                    <div className="bw-comment-avatar">
                      <UserAvatar
                        avatarUrl={comment.avatarUrl}
                        avatarFrame={comment.avatarFrame}
                        username={comment.username}
                        displayName={comment.displayName}
                        loading="lazy"
                      />
                    </div>
                    <div className="bw-comment-body">
                      <div className="bw-comment-meta">
                        <span className="bw-comment-name">{commentName}</span>
                      </div>
                      <p className="bw-comment-text">{renderBody(comment)}</p>
                    </div>
                  </>
                );

                return (
                  <div className="bw-comment-item" key={comment.id}>
                    {content}
                    {canDelete && (
                      <button
                        type="button"
                        className="bw-comment-delete-button"
                        onClick={() => onRequestDelete(comment)}
                        aria-label={t('comments.delete')}
                        title={t('comments.delete')}
                      >
                        <DeleteOutline fontSize="small" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <article className="bw-comment-card">
      <div className="bw-comment-block">
        {error && <p className="bw-helper" style={{ color: 'red' }}>{error}</p>}
        {isLoading && (
          <LoadingSpinner label={t('comments.loading')} />
        )}
        {!!visibleComments.length && (
          <div className="bw-comment-list">
            {visibleComments.map((comment) => {
              const canDelete = canModerateComments || Boolean(viewerId && (viewerId === comment.userId || viewerId === entryUserId));
              const commentName = comment.displayName || comment.username;
              const commentDate = new Date(comment.createdAt).toLocaleString(i18n.language, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
              const content = (
                <>
                  <div className="bw-comment-avatar">
                    <UserAvatar
                      avatarUrl={comment.avatarUrl}
                      avatarFrame={comment.avatarFrame}
                      username={comment.username}
                      displayName={comment.displayName}
                      loading="lazy"
                    />
                  </div>
                  <div className="bw-comment-body">
                    <div className="bw-comment-meta">
                      <span className="bw-comment-name">{commentName}</span>
                      <span className="bw-comment-date">{commentDate}</span>
                    </div>
                    {comment.replyToCommentId && comments.some(c => c.id === comment.replyToCommentId) && (
                      <button type="button" className="bw-comment-reply-link" onClick={() => document.getElementById('bw-comment-' + comment.replyToCommentId)?.scrollIntoView?.({ block: 'center' })}>
                        {t('comments.replyingTo', { name: '@' + comments.find(c => c.id === comment.replyToCommentId)?.username })}
                      </button>
                    )}
                    <p className="bw-comment-text">{renderBody(comment)}</p>
                    {viewerId && canComment && viewerId !== comment.userId && (
                      <button type="button" className="bw-comment-reply-link" onClick={() => draftReply(comment)}>{t('comments.reply')}</button>
                    )}
                    {viewerId && viewerId !== comment.userId && (
                      <UserReportPanel viewerId={viewerId} reportedUserId={comment.userId} commentId={comment.id} />
                    )}
                  </div>
                </>
              );

              return (
                <div className={'bw-comment-item' + (comment.id === focusCommentId ? ' bw-comment-focused' : '')} id={'bw-comment-' + comment.id} key={comment.id}>
                  {content}
                  {canDelete && (
                    <button
                      type="button"
                      className="bw-comment-delete-button"
                      onClick={() => onRequestDelete(comment)}
                      aria-label={t('comments.delete')}
                      title={t('comments.delete')}
                    >
                      <DeleteOutline fontSize="small" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!isLoading && focusCommentId && !comments.some(c => c.id === focusCommentId) && <p className="bw-helper">{t('comments.commentUnavailable')}</p>}
        {!isLoading && !visibleComments.length && (
          <p className="bw-helper">{t('comments.beFirst')}</p>
        )}
        {viewerId && canComment ? (
          <form
            className="bw-comment-form"
            onSubmit={(event) => {
              event.preventDefault();
              void onSubmit(reply?.id);
            }}
          >
            {reply && <div className="bw-comment-reply-chip">
              <span>{t('comments.replyingTo', { name: '@' + reply.username })}</span>
              <button type="button" onClick={cancelReply} aria-label={t('comments.cancelReply')}>×</button>
            </div>}
            {suggestions.length > 0 && (
              <div className="bw-comment-suggestions" id={listId} role="listbox" aria-label={t('comments.mentionSuggestions')}>
                {suggestions.map((user, index) => (
                  <button type="button" key={user.id} id={listId + '-' + index} role="option"
                    aria-selected={highlightedIndex === index} onPointerDown={event => event.preventDefault()} onClick={() => selectMention(user.username)}>
                    <div className="bw-comment-avatar"><UserAvatar avatarUrl={user.avatar_url} username={user.username} displayName={user.display_name} /></div>
                    <span><strong>@{user.username}</strong>{user.display_name && <small>{user.display_name}</small>}</span>
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={textarea}
              aria-label={t('comments.placeholder')}
              aria-autocomplete="list"
              aria-controls={suggestions.length ? listId : undefined}
              aria-activedescendant={suggestions.length ? listId + '-' + highlightedIndex : undefined}
              onFocus={event => { setFocused(true); setCaret(event.currentTarget.selectionStart); }}
              onBlur={() => setFocused(false)}
              onSelect={event => setCaret(event.currentTarget.selectionStart)}
              onKeyDown={event => {
                if (event.key === 'Escape') { setDismissed(true); return; }
                if (!suggestions.length || event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setSelected((highlightedIndex + (event.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length);
                } else if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  selectMention(suggestions[highlightedIndex].username);
                }
              }}
              className="bw-textarea bw-comment-input"
              rows={3}
              placeholder={t('comments.placeholder')}
              value={draft}
              onChange={(event) => { setCaret(event.target.selectionStart); setDismissed(false); setSelected(0); onDraftChange(event.target.value); }}
              maxLength={maxLength}
              disabled={isSubmitting}
            />
            <div className="bw-comment-actions">
              <button
                className="bw-btn bw-btn-primary"
                type="submit"
                disabled={isSubmitting || !draft.trim()}
              >
                {isSubmitting ? <LoadingSpinner inline label={t('comments.commenting')} /> : t('comments.comment')}
              </button>
            </div>
          </form>
        ) : (
          <p className="bw-helper">{t('comments.loginToComment')}</p>
        )}
      </div>
    </article>
  );
}
