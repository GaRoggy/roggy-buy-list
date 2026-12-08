-- Extend the existing owner-scoped reminders table for one-time Layne delivery.
-- Existing calendar reminders retain their current source and behavior.
alter table public.reminders
  add column if not exists original_request text,
  add column if not exists spoken_text text,
  add column if not exists time_zone text not null default 'America/Chicago',
  add column if not exists delivery_mechanism text not null default 'calendar',
  add column if not exists delivery_time time,
  add column if not exists creation_channel text not null default 'imported',
  add column if not exists originating_interaction_id text,
  add column if not exists idempotency_key text,
  add column if not exists lifecycle_status text not null default 'pending',
  add column if not exists delivery_attempts integer not null default 0,
  add column if not exists delivered_at timestamptz,
  add column if not exists routine_execution_id text,
  add column if not exists delivery_evidence text not null default 'unknown',
  add column if not exists delivery_attempted_at timestamptz,
  add column if not exists modification_history jsonb not null default '[]'::jsonb,
  add column if not exists modified_at timestamptz;

alter table public.reminders
  add constraint reminders_delivery_mechanism_check
    check (delivery_mechanism in ('calendar','good_morning','timed')),
  add constraint reminders_creation_channel_check
    check (creation_channel in ('voice','text','website','imported','system')),
  add constraint reminders_lifecycle_status_check
    check (lifecycle_status in ('pending','delivering','delivered','cancelled','failed','expired')),
  add constraint reminders_delivery_evidence_check
    check (delivery_evidence in ('unknown','accepted','verified')),
  add constraint reminders_delivery_attempts_check
    check (delivery_attempts >= 0 and delivery_attempts <= 100);

create unique index if not exists reminders_owner_idempotency_key
  on public.reminders(user_id,idempotency_key) where idempotency_key is not null;
create index if not exists reminders_morning_delivery_due
  on public.reminders(user_id,start_date,lifecycle_status)
  where source='manual' and delivery_mechanism='good_morning';

create or replace function public.track_manual_reminder_modification()
returns trigger language plpgsql set search_path = public as $$
declare
  changes jsonb := '{}'::jsonb;
begin
  if new.source <> 'manual' then return new; end if;
  if old.title is distinct from new.title then
    changes := changes || jsonb_build_object('title', jsonb_build_object('from',old.title,'to',new.title));
  end if;
  if old.start_date is distinct from new.start_date then
    changes := changes || jsonb_build_object('start_date', jsonb_build_object('from',old.start_date,'to',new.start_date));
  end if;
  if old.start_at is distinct from new.start_at then
    changes := changes || jsonb_build_object('start_at', jsonb_build_object('from',old.start_at,'to',new.start_at));
  end if;
  if old.spoken_text is distinct from new.spoken_text then
    changes := changes || jsonb_build_object('spoken_text', jsonb_build_object('from',old.spoken_text,'to',new.spoken_text));
  end if;
  if old.delivery_mechanism is distinct from new.delivery_mechanism then
    changes := changes || jsonb_build_object('delivery_mechanism', jsonb_build_object('from',old.delivery_mechanism,'to',new.delivery_mechanism));
  end if;
  if changes <> '{}'::jsonb then
    new.modification_history := coalesce(old.modification_history,'[]'::jsonb) ||
      jsonb_build_array(jsonb_build_object('changed_at',now(),'changes',changes));
    new.modified_at := now();
  end if;
  return new;
end $$;

drop trigger if exists reminders_track_manual_modification on public.reminders;
create trigger reminders_track_manual_modification
before update on public.reminders
for each row execute function public.track_manual_reminder_modification();

revoke all on function public.track_manual_reminder_modification() from public,anon,authenticated;
grant execute on function public.track_manual_reminder_modification() to service_role;
