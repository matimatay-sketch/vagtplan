-- Whether a written reason is required when registered time deviates from the
-- plan and no deviation reason (cause) is set up for the situation.
-- Off by default: the field is optional until the organization turns it on
-- (Opsætning → Tidsregistrering). The app enforces it when saving.
alter table public.organization_settings
  add column time_reason_required boolean not null default false;
