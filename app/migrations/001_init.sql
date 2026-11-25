create table if not exists users (
    id            uuid primary key default gen_random_uuid(),
    username      text not null,
    password_hash text not null,
    created_at    timestamptz not null default now()
);

create unique index if not exists users_username_lower_idx on users (lower(username));

create table if not exists sessions (
    token_hash text primary key,
    user_id    uuid not null references users (id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);

create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_expires_idx on sessions (expires_at);

create table if not exists tracks (
    id          uuid primary key,
    title       text not null,
    artist      text not null default '',
    album       text not null default '',
    duration_ms integer not null default 0 check (duration_ms >= 0),
    file_name   text not null unique,
    file_size   bigint not null check (file_size > 0),
    mime        text not null default 'audio/mpeg',
    sha256      text not null unique,
    cover_name  text,
    cover_mime  text,
    search_text text not null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create index if not exists tracks_created_idx on tracks (created_at desc);
create index if not exists tracks_title_lower_idx on tracks (lower(title));
create index if not exists tracks_artist_lower_idx on tracks (lower(artist));

create table if not exists favorites (
    user_id    uuid not null references users (id) on delete cascade,
    track_id   uuid not null references tracks (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, track_id)
);

create index if not exists favorites_track_idx on favorites (track_id);
