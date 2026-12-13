-- Multi-user accounts, shared library metadata, playlists and listening history.

alter table users add column if not exists email text;
alter table users add column if not exists email_verified_at timestamptz;
alter table users add column if not exists role text not null default 'user';
alter table users add column if not exists display_name text not null default '';
alter table users add column if not exists theme text not null default 'dark';
alter table users add column if not exists blocked_at timestamptz;
alter table users add column if not exists pending_email text;

alter table users add constraint users_role_check check (role in ('admin', 'user'));
alter table users add constraint users_theme_check check (theme in ('dark', 'light'));

create unique index if not exists users_email_lower_idx
    on users (lower(email)) where email is not null;
create unique index if not exists users_pending_email_lower_idx
    on users (lower(pending_email)) where pending_email is not null;
create index if not exists users_created_idx on users (created_at);

-- The old app had exactly one account. Preserve it as the administrator.
update users set role = 'admin'
where id = (select id from users order by created_at asc, id asc limit 1);

alter table tracks add column if not exists uploaded_by uuid
    references users (id) on delete set null;
alter table tracks add column if not exists genre text not null default '';
alter table tracks add column if not exists release_year integer;

alter table tracks add constraint tracks_release_year_check
    check (release_year is null or (release_year between 1900 and 2100));

create index if not exists tracks_genre_lower_idx on tracks (lower(genre));
create index if not exists tracks_release_year_idx on tracks (release_year);
create index if not exists tracks_uploaded_by_idx on tracks (uploaded_by);

create table if not exists playlists (
    id          uuid primary key default gen_random_uuid(),
    owner_id    uuid not null references users (id) on delete cascade,
    name        text not null,
    description text not null default '',
    is_public   boolean not null default false,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    constraint playlists_name_check check (char_length(name) between 1 and 100),
    constraint playlists_description_check check (char_length(description) <= 500)
);

create index if not exists playlists_owner_idx on playlists (owner_id, updated_at desc);
create index if not exists playlists_public_idx
    on playlists (updated_at desc) where is_public;

create table if not exists playlist_tracks (
    playlist_id uuid not null references playlists (id) on delete cascade,
    track_id    uuid not null references tracks (id) on delete cascade,
    position    integer not null default 0,
    added_at    timestamptz not null default now(),
    primary key (playlist_id, track_id),
    constraint playlist_tracks_position_check check (position >= 0)
);

create index if not exists playlist_tracks_order_idx
    on playlist_tracks (playlist_id, position, added_at);
create index if not exists playlist_tracks_track_idx on playlist_tracks (track_id);

create table if not exists listening_history (
    user_id        uuid not null references users (id) on delete cascade,
    track_id       uuid not null references tracks (id) on delete cascade,
    last_played_at timestamptz not null default now(),
    play_count     integer not null default 1,
    primary key (user_id, track_id),
    constraint listening_history_count_check check (play_count > 0)
);

create index if not exists listening_history_user_idx
    on listening_history (user_id, last_played_at desc);

create table if not exists auth_tokens (
    token_hash text primary key,
    user_id    uuid not null references users (id) on delete cascade,
    kind       text not null,
    email      text,
    expires_at timestamptz not null,
    used_at    timestamptz,
    created_at timestamptz not null default now(),
    constraint auth_tokens_kind_check
        check (kind in ('verify_email', 'reset_password', 'change_email'))
);

create index if not exists auth_tokens_user_kind_idx on auth_tokens (user_id, kind);
create index if not exists auth_tokens_expires_idx on auth_tokens (expires_at);
