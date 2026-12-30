import { reportReasonKey, isReportReason } from '../../lib/reportReasons';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';

type Report = { id: string; comment_id: string; reporter_id: string; reason: string; details: string | null; created_at: string };
type Review = { id: string; body: string | null };
export function AdminCommentReports() {
  const { t } = useTranslation();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const pending = () => supabase.from('comment_reports').select('id,comment_id,reporter_id,reason,details,created_at').eq('status','pending');
      const [safety, general] = await Promise.all([
        pending().eq('reason','child_safety').order('created_at',{ascending:true}).limit(50),
        pending().neq('reason','child_safety').order('created_at',{ascending:true}).limit(50),
      ]);
      if (safety.error || general.error) throw safety.error || general.error;
      setReports([...(safety.data ?? []), ...(general.data ?? [])] as Report[]);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(),0); return () => window.clearTimeout(timer); }, [load]);
  const inspect = async (item: Report) => {
    setWorking(true); setError(false); setConfirm(null); setReview(null);
    try {
      const { data, error: resultError } = await supabase.from('entry_comments').select('id,body').eq('id',item.comment_id).maybeSingle();
      if (resultError) throw resultError;
      setReview({id:item.id,body:data?.body ?? null});
    } catch { setError(true); }
    finally { setWorking(false); }
  };
  const act = async (item: Report, action: 'remove' | 'dismiss') => {
    if (working || review?.id !== item.id || (action === 'remove' && confirm !== item.id)) return;
    setWorking(true); setError(false);
    try {
      const { data, error: resultError } = await supabase.rpc('moderate_comment_report',{p_report_id:item.id,p_action:action});
      if (resultError || data !== true) throw new Error('Review not acknowledged');
      setReview(null); setConfirm(null); await load();
    } catch { setError(true); }
    finally { setWorking(false); }
  };
  return <section className="bw-card" style={{marginBottom:12}}>
    <h3>{t('legal.adminCommentReports')}</h3>
    <button type="button" className="bw-btn bw-btn-ghost" onClick={()=>void load()} disabled={loading||working}>{t('legal.adminRefresh')}</button>
    {error && <p role="alert">{t('legal.adminReportsError')}</p>}
    {loading ? <LoadingSpinner /> : !error && !reports.length ? <p className="bw-helper">{t('legal.adminNoReports')}</p> : null}
    {!loading && reports.map(item=><article key={item.id} className="bw-card" style={{marginTop:8,overflowWrap:'anywhere'}}>
      <strong>{isReportReason(item.reason) ? t(reportReasonKey(item.reason)) : item.reason}</strong>
      {item.reason==='child_safety'&&<p className="bw-helper">{t('legal.childReportText')}</p>}
      <p className="bw-helper">{new Date(item.created_at).toLocaleString()}</p>
      <p>{t('legal.adminReporter')}: {item.reporter_id}</p>
      {item.details&&<p>{t('legal.adminReportDetails')}: {item.details}</p>}
      {review?.id !== item.id ?
        <button type="button" className="bw-btn bw-btn-ghost" disabled={working} onClick={()=>void inspect(item)}>{t('legal.reviewComment')}</button>
        : <>
          <p>{review.body ?? t('legal.commentNoLongerAvailable')}</p>
          {confirm===item.id ? <>
            <p>{t('legal.removeCommentConfirm')}</p>
            <button type="button" className="bw-btn bw-btn-ghost" disabled={working} onClick={()=>setConfirm(null)}>{t('common.cancel')}</button>
            <button type="button" className="bw-btn bw-btn-danger" disabled={working} onClick={()=>void act(item,'remove')}>{t('legal.removeCommentAction')}</button>
          </> : <>
            <button type="button" className="bw-btn bw-btn-danger-outline" disabled={working} onClick={()=>setConfirm(item.id)}>{t('legal.removeCommentAction')}</button>
            <button type="button" className="bw-btn bw-btn-ghost" disabled={working} onClick={()=>void act(item,'dismiss')}>{t('legal.adminDismiss')}</button>
          </>}
        </>}
    </article>)}
  </section>;
}
