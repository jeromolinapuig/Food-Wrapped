import { supabase } from './supabaseClient';
import { isReportReason, type ReportReason, type ReportOutcome } from './reportReasons';

export async function submitEntryReport(entryId: string, reporterId: string, reason: ReportReason): Promise<ReportOutcome> {
  const { data: previous, error: readError } = await supabase.from('entry_reports')
    .select('id,reason,status').eq('entry_id', entryId).eq('reporter_id', reporterId).maybeSingle();
  if (readError) throw readError;

  if (previous) {
    // Preserve closed cases and classified pending reports. Upgrade a legacy
    // pending report or a newly raised child-safety concern in place.
    if (previous.status !== 'pending' || previous.reason === reason ||
        (isReportReason(previous.reason) && (reason !== 'child_safety' || previous.reason === 'child_safety'))) {
      return 'duplicate';
    }
    let update = supabase.from('entry_reports').update({ reason }).eq('id', previous.id).eq('reporter_id', reporterId).eq('status', 'pending');
    update = previous.reason === null ? update.is('reason', null) : update.eq('reason', previous.reason);
    const { data, error } = await update.select('id').maybeSingle();
    if (error) throw error;
    return data ? 'success' : 'duplicate';
  }

  const { error } = await supabase.from('entry_reports').insert({
    entry_id: entryId, reporter_id: reporterId, reason, status: 'pending',
  });
  if (error?.code === '23505') return 'duplicate';
  if (error) throw error;
  return 'success';
}
