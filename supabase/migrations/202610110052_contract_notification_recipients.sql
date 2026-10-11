begin;

-- Recipients are stored per contract so the future scheduler never has to
-- guess who should receive a sensitive commercial reminder. This migration
-- deliberately does not schedule or dispatch any e-mail.
alter table public.company_contracts
  add column if not exists notification_recipients jsonb not null default '[]'::jsonb
  check (jsonb_typeof(notification_recipients) = 'array');

comment on column public.company_contracts.notification_recipients is
  'Validated e-mail addresses approved to receive future contractual alerts. No sender consumes this column yet.';

commit;
