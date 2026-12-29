-- Follow-up to 20261228000100_add_user_reports.sql.
-- Validate in staging; do not apply before reviewing existing admin authorization.
begin;

-- A pending spam/harassment report must not prevent a later safety report.
-- Keep deduplication for the same reporter, target and open reason.
create unique index user_reports_one_pending_per_pair_reason
  on public.user_reports (reporter_id, reported_user_id, reason) where status = 'pending';

drop index public.user_reports_one_pending_per_pair;

create index user_reports_pending_reason_created_at
  on public.user_reports (reason, created_at) where status = 'pending';

commit;
