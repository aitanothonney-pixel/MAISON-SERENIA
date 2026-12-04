-- ============================================================================
-- Maison Serenia — Migration 0005 : suivi e-commerce (tableau de bord admin)
--
-- Événements anonymisés, enregistrés côté serveur. Aucune donnée personnelle :
-- ni nom, ni e-mail, ni adresse, ni téléphone, ni adresse IP. L'identifiant
-- visiteur est un identifiant aléatoire, créé seulement si le visiteur accepte
-- le suivi. Lecture et écriture réservées au rôle service_role (serveur).
--
-- Fuseau d'affichage : Europe/Zurich (jours, semaines et mois).
-- À appliquer après 0004. Ne modifie aucune table existante.
-- ============================================================================

create table if not exists analytics_events (
  id             bigint generated always as identity primary key,
  occurred_at    timestamptz not null,
  received_at    timestamptz not null default now(),
  name           text not null check (name in (
                   'page_view', 'add_to_cart', 'remove_from_cart',
                   'begin_checkout', 'cart_snapshot', 'purchase')),
  visitor_id     text check (visitor_id is null or visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  path           text check (path is null or char_length(path) <= 200),
  product_id     integer check (product_id is null or product_id > 0),
  product_name   text check (product_name is null or char_length(product_name) <= 160),
  category       text check (category is null or char_length(category) <= 80),
  variant        text check (variant is null or char_length(variant) <= 120),
  unit_price_chf numeric(10,2) check (unit_price_chf is null or unit_price_chf >= 0),
  quantity       integer check (quantity is null or quantity between 1 and 999),
  value_chf      numeric(12,2) check (value_chf is null or value_chf >= 0),
  cart           jsonb check (cart is null or jsonb_typeof(cart) = 'array'),
  order_ref      text check (order_ref is null or char_length(order_ref) <= 120),
  -- Clé d'idempotence : un achat (une session Stripe) n'est enregistré qu'une fois
  dedupe_key     text unique
);

create index if not exists idx_analytics_occurred       on analytics_events (occurred_at);
create index if not exists idx_analytics_name_occurred  on analytics_events (name, occurred_at);
create index if not exists idx_analytics_visitor_time   on analytics_events (visitor_id, occurred_at)
  where visitor_id is not null;
create index if not exists idx_analytics_received       on analytics_events (received_at);

-- Accès direct interdit aux rôles publics ; seul le serveur (service_role) lit et écrit.
alter table analytics_events enable row level security;
revoke all on analytics_events from anon, authenticated;

-- ── Paniers abandonnés ──────────────────────────────────────────────────────
-- Un panier est abandonné si, pour un visiteur, son DERNIER état connu contient
-- des articles, qu'il n'a pas changé depuis p_delay_min minutes, et qu'aucun
-- achat n'a suivi. Un panier vidé (état vide) ou acheté n'est jamais abandonné.
create or replace function analytics_abandoned_carts(p_from timestamptz, p_to timestamptz, p_delay_min integer)
returns table (visitor_id text, last_action_at timestamptz, cart jsonb, value_chf numeric, item_count integer)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with last_snapshot as (
    select e.visitor_id, e.occurred_at, e.cart,
           row_number() over (partition by e.visitor_id order by e.occurred_at desc, e.id desc) as rn
    from analytics_events e
    where e.name = 'cart_snapshot'
      and e.visitor_id is not null
      and e.occurred_at >= p_from and e.occurred_at < p_to
  )
  select s.visitor_id,
         s.occurred_at as last_action_at,
         s.cart,
         (select round(coalesce(sum((l->>'u')::numeric * (l->>'q')::integer), 0), 2)
            from jsonb_array_elements(s.cart) as l) as value_chf,
         (select coalesce(sum((l->>'q')::integer), 0)::integer
            from jsonb_array_elements(s.cart) as l) as item_count
  from last_snapshot s
  where s.rn = 1
    and jsonb_array_length(s.cart) > 0
    and s.occurred_at < now() - make_interval(mins => p_delay_min)
    and not exists (
      select 1 from analytics_events a
      where a.name = 'purchase'
        and a.visitor_id = s.visitor_id
        and a.occurred_at > s.occurred_at
    );
$$;

-- ── Séries par jour, semaine ou mois (fuseau Europe/Zurich) ─────────────────
create or replace function analytics_series(p_from timestamptz, p_to timestamptz, p_granularity text, p_delay_min integer)
returns table (bucket_start timestamptz, visitors bigint, page_views bigint, add_to_cart bigint,
               abandoned_carts bigint, checkouts_started bigint, orders bigint, revenue_chf numeric)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if p_granularity not in ('day', 'week', 'month') then
    raise exception 'granularite inconnue : %', p_granularity using errcode = '22023';
  end if;

  return query
  with events_bucketed as (
    select date_trunc(p_granularity, e.occurred_at at time zone 'Europe/Zurich') at time zone 'Europe/Zurich' as bucket,
           e.name, e.visitor_id, e.value_chf
    from analytics_events e
    where e.occurred_at >= p_from and e.occurred_at < p_to
      and e.name <> 'cart_snapshot'
  ),
  events_agg as (
    select eb.bucket,
           count(distinct eb.visitor_id) filter (where eb.name = 'page_view')  as n_visitors,
           count(*) filter (where eb.name = 'page_view')                       as n_page_views,
           count(*) filter (where eb.name = 'add_to_cart')                     as n_add_to_cart,
           count(*) filter (where eb.name = 'begin_checkout')                  as n_checkouts,
           count(*) filter (where eb.name = 'purchase')                        as n_orders,
           coalesce(sum(eb.value_chf) filter (where eb.name = 'purchase'), 0)  as n_revenue
    from events_bucketed eb
    group by eb.bucket
  ),
  abandons_agg as (
    select date_trunc(p_granularity, ab.last_action_at at time zone 'Europe/Zurich') at time zone 'Europe/Zurich' as bucket,
           count(*) as n_abandoned
    from analytics_abandoned_carts(p_from, p_to, p_delay_min) ab
    group by 1
  )
  select coalesce(ea.bucket, aa.bucket),
         coalesce(ea.n_visitors, 0),
         coalesce(ea.n_page_views, 0),
         coalesce(ea.n_add_to_cart, 0),
         coalesce(aa.n_abandoned, 0),
         coalesce(ea.n_checkouts, 0),
         coalesce(ea.n_orders, 0),
         coalesce(ea.n_revenue, 0)
  from events_agg ea
  full outer join abandons_agg aa on aa.bucket = ea.bucket
  order by 1;
end;
$$;

-- ── Produits ajoutés au panier ──────────────────────────────────────────────
create or replace function analytics_products(p_from timestamptz, p_to timestamptz)
returns table (product_id integer, product_name text, category text, variant text, adds bigint,
               quantity bigint, avg_unit_price_chf numeric, value_chf numeric)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select e.product_id,
         max(e.product_name),
         max(e.category),
         e.variant,
         count(*),
         coalesce(sum(e.quantity), 0),
         round(avg(e.unit_price_chf), 2),
         round(coalesce(sum(e.unit_price_chf * e.quantity), 0), 2)
  from analytics_events e
  where e.name = 'add_to_cart'
    and e.occurred_at >= p_from and e.occurred_at < p_to
  group by e.product_id, e.variant
  order by count(*) desc, max(e.product_name) asc, e.variant asc nulls first;
$$;

-- ── Ajouts au panier, du plus récent au plus ancien (date et heure) ─────────
create or replace function analytics_adds(p_from timestamptz, p_to timestamptz, p_limit integer, p_offset integer)
returns table (occurred_at timestamptz, product_id integer, product_name text, variant text,
               quantity integer, unit_price_chf numeric, value_chf numeric)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select e.occurred_at, e.product_id, e.product_name, e.variant, e.quantity, e.unit_price_chf,
         round(e.unit_price_chf * e.quantity, 2)
  from analytics_events e
  where e.name = 'add_to_cart'
    and e.occurred_at >= p_from and e.occurred_at < p_to
  order by e.occurred_at desc, e.id desc
  limit least(greatest(p_limit, 1), 200)
  offset greatest(p_offset, 0);
$$;

-- ── Liste des paniers abandonnés (sans identifiant visiteur) ────────────────
create or replace function analytics_abandoned_list(p_from timestamptz, p_to timestamptz, p_delay_min integer,
                                                    p_limit integer, p_offset integer)
returns table (last_action_at timestamptz, item_count integer, value_chf numeric, cart jsonb)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select ab.last_action_at, ab.item_count, ab.value_chf, ab.cart
  from analytics_abandoned_carts(p_from, p_to, p_delay_min) ab
  order by ab.last_action_at desc
  limit least(greatest(p_limit, 1), 200)
  offset greatest(p_offset, 0);
$$;

-- ── Taux de conversion : visiteurs ayant acheté / visiteurs (en %) ──────────
create or replace function analytics_conversion(p_from timestamptz, p_to timestamptz)
returns table (visitors bigint, buyers bigint, conversion_pct numeric)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with visitors_set as (
    select distinct e.visitor_id
    from analytics_events e
    where e.name = 'page_view' and e.visitor_id is not null
      and e.occurred_at >= p_from and e.occurred_at < p_to
  ),
  buyers_set as (
    select distinct e.visitor_id
    from analytics_events e
    where e.name = 'purchase' and e.visitor_id is not null
      and e.occurred_at >= p_from and e.occurred_at < p_to
      and e.visitor_id in (select v.visitor_id from visitors_set v)
  )
  select (select count(*) from visitors_set),
         (select count(*) from buyers_set),
         case when (select count(*) from visitors_set) = 0 then null
              else round(100.0 * (select count(*) from buyers_set) / (select count(*) from visitors_set), 2)
         end;
$$;

-- ── Conservation : suppression des événements trop anciens ──────────────────
-- Durée par défaut : 400 jours (environ 13 mois). Minimum : 30 jours.
create or replace function analytics_purge(p_keep_days integer default 400)
returns bigint
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  supprimes bigint;
begin
  if p_keep_days < 30 then
    raise exception 'conservation minimale : 30 jours' using errcode = '22023';
  end if;
  delete from analytics_events where received_at < now() - make_interval(days => p_keep_days);
  get diagnostics supprimes = row_count;
  return supprimes;
end;
$$;

-- ── Droits : fonctions réservées au serveur ─────────────────────────────────
revoke all on function analytics_abandoned_carts(timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke all on function analytics_series(timestamptz, timestamptz, text, integer)     from public, anon, authenticated;
revoke all on function analytics_products(timestamptz, timestamptz)                  from public, anon, authenticated;
revoke all on function analytics_adds(timestamptz, timestamptz, integer, integer)    from public, anon, authenticated;
revoke all on function analytics_abandoned_list(timestamptz, timestamptz, integer, integer, integer) from public, anon, authenticated;
revoke all on function analytics_conversion(timestamptz, timestamptz)                from public, anon, authenticated;
revoke all on function analytics_purge(integer)                                      from public, anon, authenticated;

grant execute on function analytics_abandoned_carts(timestamptz, timestamptz, integer) to service_role;
grant execute on function analytics_series(timestamptz, timestamptz, text, integer)     to service_role;
grant execute on function analytics_products(timestamptz, timestamptz)                  to service_role;
grant execute on function analytics_adds(timestamptz, timestamptz, integer, integer)    to service_role;
grant execute on function analytics_abandoned_list(timestamptz, timestamptz, integer, integer, integer) to service_role;
grant execute on function analytics_conversion(timestamptz, timestamptz)                to service_role;
grant execute on function analytics_purge(integer)                                      to service_role;
