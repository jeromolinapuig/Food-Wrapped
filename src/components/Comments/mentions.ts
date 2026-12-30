import type { CommentMention } from './types';

const tokenPattern = /(?<![\p{L}\p{N}_@])(@\[([^[\]\r\n]{1,100})\]|@([\p{L}\p{N}_.-]{1,100}))(?![\p{L}\p{N}_.-])/gu;

export const mentionToken = (username: string) => {
  if (/^[\p{L}\p{N}_.-]{1,100}$/u.test(username)) return '@' + username;
  if (username && username.length <= 100 && !/[[\]\r\n]/.test(username)) return '@[' + username + ']';
  return null;
};

export function activeMention(value: string, caret: number) {
  const match = /(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{N}_.-]{0,100})$/u.exec(value.slice(0, caret));
  if (!match) return null;
  const start = caret - match[1].length - 1;
  // Replace the rest of the token too when editing in the middle.
  const tail = /^[\p{L}\p{N}_.-]*/u.exec(value.slice(caret))?.[0] ?? '';
  return { start, end: caret + tail.length, query: match[1] };
}

export function insertMention(value: string, caret: number, username: string, maxLength: number) {
  const active = activeMention(value, caret);
  const token = mentionToken(username);
  if (!active || !token) return null;
  const replacement = token + (value[active.end] === ' ' ? '' : ' ');
  const next = value.slice(0, active.start) + replacement + value.slice(active.end);
  return next.length <= maxLength ? { value: next, caret: active.start + replacement.length } : null;
}

export type MentionSegment = { text: string; mention?: CommentMention };

export function splitMentions(body: string, mentions: CommentMention[] = []): MentionSegment[] {
  const byToken = new Map(mentions.map(mention => [mention.token, mention]));
  const parts: MentionSegment[] = [];
  let previous = 0;
  for (const match of body.matchAll(tokenPattern)) {
    const mention = byToken.get(match[1]);
    if (!mention) continue;
    const start = match.index ?? 0;
    if (start > previous) parts.push({ text: body.slice(previous, start) });
    parts.push({ text: '@' + mention.username, mention });
    previous = start + match[1].length;
  }
  if (previous < body.length) parts.push({ text: body.slice(previous) });
  return parts;
}
