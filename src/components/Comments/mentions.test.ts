import { describe, expect, it } from 'vitest';
import { activeMention, insertMention, mentionToken, splitMentions } from './mentions';

describe('comment mentions', () => {
  it('only activates a real mention at the caret, not an email address', () => {
    expect(activeMention('hello @je', 9)).toEqual({start:6,end:9,query:'je'});
    expect(activeMention('hello@example', 13)).toBeNull();
    expect(activeMention('hi @jero next', 6)).toEqual({start:3,end:8,query:'je'});
  });
  it('replaces a partial token and handles spaces in usernames', () => {
    expect(insertMention('hi @jer', 7, 'jero', 30)).toEqual({value:'hi @jero ',caret:9});
    expect(mentionToken('Jero Molina')).toBe('@[Jero Molina]');
    expect(insertMention('@j', 2, 'Jero Molina', 5)).toBeNull();
  });
  it('only links server-resolved tokens and preserves stable user IDs', () => {
    const mention = {userId:'abc',username:'jero',token:'@jero'};
    expect(splitMentions('hi @jero and @other, @jero', [mention])).toEqual([
      {text:'hi '},{text:'@jero',mention},{text:' and @other, '},{text:'@jero',mention},
    ]);
    expect(splitMentions('email@jero', [mention])).toEqual([{text:'email@jero'}]);
  });
});
