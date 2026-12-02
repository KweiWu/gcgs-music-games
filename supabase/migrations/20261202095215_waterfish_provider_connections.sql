-- Store encrypted third-party OAuth connections.
-- Tokens must only be accessed by trusted server-side code.

create table public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  provider text not null,
  provider_user_id text not null,
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint provider_connections_user_provider_unique
    unique (user_id, provider)
);

create index provider_connections_provider_user_idx
  on public.provider_connections (provider, provider_user_id);

alter table public.provider_connections enable row level security;

revoke all on table public.provider_connections
  from anon, authenticated;

grant all on table public.provider_connections
  to service_role;

comment on table public.provider_connections is
  'Server-side encrypted OAuth connections for external game services.';

comment on column public.provider_connections.encrypted_access_token is
  'AES-256-GCM encrypted access token. Never expose to browser clients.';

comment on column public.provider_connections.encrypted_refresh_token is
  'AES-256-GCM encrypted refresh token. Never expose to browser clients.';
