-- 0020_custom_model_requests.sql - "make me a 3D model of this picture".
--
-- Apply after 0019_name_charm_photos.sql.
--
-- The owner's brief, 26 November 2026: a customer uploads a picture (a photo,
-- a chibi drawing) and leaves their contact details. The studio designs the
-- model, then contacts them with a price, from $40. Nothing is paid online at
-- this point, so this is an enquiry with pictures, not an order.
--
-- Same shape and the same reasoning as contact_enquiries in 0006: the request
-- is a row before it is an email, so a mail provider that is down costs the
-- owner a prompt rather than costing the customer their request. Read the
-- grants block of 0006 for why the browser key gets nothing at all here.
--
-- THE PICTURES. They live in a PRIVATE storage bucket, `custom-requests`,
-- which the route creates on first use with the service-role key (storage is a
-- Supabase feature, not a PostgreSQL one, so it cannot be tested by
-- verify-sql.sh and is deliberately not in a migration; see storage.sql). This
-- table holds the object paths only, never URLs. The studio screen signs a
-- short-lived URL per view. A customer's photo of their own face, or their
-- child's, must never sit in a public bucket.

create table if not exists public.custom_model_requests (
  id            uuid primary key default gen_random_uuid(),

  -- Bounds duplicated from the zod schema in app/api/custom-model/route.ts on
  -- purpose; the two must move together, as in 0006.
  name          text not null check (char_length(name) between 1 and 100),
  email         text not null check (char_length(email) between 3 and 200),
  phone         text check (phone is null or char_length(phone) <= 40),
  -- What they want made: "me as a keychain", "our dog, sitting", a size.
  description   text not null check (char_length(description) between 5 and 2000),
  -- Object paths inside the `custom-requests` bucket, in upload order.
  photo_paths   text[] not null default '{}'
                  check (cardinality(photo_paths) between 1 and 3),

  received_at   timestamptz not null default now(),
  notified_at   timestamptz,

  -- Set from the studio once the customer has been contacted with a design
  -- and a quote. Null is the open state.
  handled_at    timestamptz,
  handled_by    uuid references auth.users(id) on delete set null,
  handling_note text check (handling_note is null or char_length(handling_note) <= 2000)
);

create index if not exists custom_model_requests_open_idx
  on public.custom_model_requests (received_at desc)
  where handled_at is null;

comment on table public.custom_model_requests is
  'Custom 3D model requests from /custom: contact details, a description and '
  'paths to the uploaded pictures in the private custom-requests bucket. '
  'Written before the studio notification is attempted. service_role only.';

alter table public.custom_model_requests enable row level security;
revoke all on table public.custom_model_requests from public;
revoke all on table public.custom_model_requests from anon, authenticated;
grant select, insert, update, delete on table public.custom_model_requests to service_role;
