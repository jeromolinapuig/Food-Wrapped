import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  select: vi.fn(), update: vi.fn(), insert: vi.fn(), eq: vi.fn(), is: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock('./supabaseClient', () => ({ supabase: { from: () => mocks } }));
import { submitEntryReport } from './entryReports';

describe('submit entry report', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const name of ['select','update','eq','is'] as const) mocks[name].mockReturnValue(mocks);
    mocks.insert.mockResolvedValue({ error: null });
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  });
  it('records selected category on a new report', async () => {
    expect(await submitEntryReport('post','viewer','spam')).toBe('success');
    expect(mocks.insert).toHaveBeenCalledWith({ entry_id: 'post', reporter_id: 'viewer', reason:'spam', status:'pending' });
  });
  it('updates the old generic pending report with the chosen reason', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { id:'legacy', reason:'reportado desde feed', status:'pending' }, error:null })
      .mockResolvedValueOnce({data:{id:'legacy'},error:null});
    expect(await submitEntryReport('post','viewer','spam')).toBe('success');
    expect(mocks.update).toHaveBeenCalledWith({reason:'spam'});
    expect(mocks.eq).toHaveBeenCalledWith('status','pending');
    expect(mocks.eq).toHaveBeenCalledWith('reason','reportado desde feed');
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it('allows escalation but not replacement of a child-safety report', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({data:{id:'r',reason:'spam',status:'pending'},error:null})
      .mockResolvedValueOnce({data:{id:'r'},error:null});
    expect(await submitEntryReport('post','viewer','child_safety')).toBe('success');
    expect(mocks.update).toHaveBeenCalledWith({reason:'child_safety'});
    mocks.update.mockClear();
    mocks.maybeSingle.mockResolvedValueOnce({data:{id:'r',reason:'child_safety',status:'pending'},error:null});
    expect(await submitEntryReport('post','viewer','spam')).toBe('duplicate');
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not silently reopen a resolved report', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({data:{id:'r',reason:'spam',status:'resolved'},error:null});
    expect(await submitEntryReport('post','viewer','child_safety')).toBe('duplicate');
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('handles constraint conflicts and unexpected errors distinctly', async () => {
    mocks.insert.mockResolvedValueOnce({error:{code:'23505'}}).mockResolvedValueOnce({error:{code:'42501'}});
    expect(await submitEntryReport('post','viewer','other')).toBe('duplicate');
    await expect(submitEntryReport('post','viewer','other')).rejects.toEqual({code:'42501'});
  });
});
