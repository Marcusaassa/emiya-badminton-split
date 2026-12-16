-- 排行榜云同步建表：在腾讯云 CloudBase 控制台 -> 数据库 -> SQL 编辑器 执行一次
create table if not exists public.matches (
  id text primary key,
  team_code text not null default '',
  a text not null,
  a_score int not null default 0,
  b text not null,
  b_score int not null default 0,
  win text not null default 'draw',
  played_at bigint not null default 0,
  created_at bigint not null default 0
);
create table if not exists public.pigeons (
  id text primary key,
  team_code text not null default '',
  name text not null,
  count int not null default 0,
  unique (team_code, name)
);
alter table public.matches enable row level security;
alter table public.pigeons enable row level security;
drop policy if exists allow_all_anon on public.matches;
drop policy if exists allow_all_anon on public.pigeons;
create policy allow_all_anon on public.matches for all to anon using (true) with check (true);
create policy allow_all_anon on public.pigeons for all to anon using (true) with check (true);
grant select, insert, update, delete on public.matches to anon;
grant select, insert, update, delete on public.pigeons to anon;
