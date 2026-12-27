-- Réservations de stands de la Brocante de Temploux.
-- SQL courant : seules les parties « Supabase » ci-dessous sont à adapter pour une autre base.

create table public.demandes (
  numero          text primary key,                      -- 261227-001 : date de la demande, puis ordre du jour
  recue_le        timestamptz not null default now(),
  modifiee_le     timestamptz not null default now(),
  edition         smallint not null,                     -- année de la brocante
  langue          text not null,

  -- Ce que l'exposant a répondu (mêmes noms que dans reglages/formulaires.yml)
  situation       text not null,                         -- type : riverain, ancien, ancien_change, nouveau
  prenom          text not null,
  nom             text not null,
  rue             text not null,
  numero_maison   text not null,
  code_postal     text not null,
  localite        text not null,
  gsm             text not null,
  telephone       text not null default '',
  email           text not null,
  tva             text not null default '',
  genre           text not null,                         -- brocante, collections, les_deux
  jours           text not null,                         -- deux_jours, samedi, dimanche
  facade          numeric(5,2) not null,
  profondeur      numeric(5,2) not null,
  circuits        text not null default '',
  collections     text not null default '',
  laissez_passer  smallint not null,
  remarque        text not null default '',

  -- Ce que le comité ajoute
  statut          text not null default 'recu',
  zone            text not null default '',
  emplacement     text not null default '',
  montant         numeric(8,2),
  note            text not null default '',

  -- Technique, jamais montré
  reference       text not null unique,                  -- empreinte du secret gardé par la page de l'exposant
  envois          smallint not null default 0            -- nombre d'e-mails envoyés pour cette demande
);
create index demandes_recue_le on public.demandes (recue_le);

-- Le dernier numéro donné chaque jour. Un numéro effacé n'est jamais redonné.
create table public.compteurs (
  jour    date primary key,
  dernier integer not null
);

-- Les personnes du comité qui peuvent ouvrir comite.html
create table public.comite (
  utilisateur uuid primary key references auth.users (id) on delete cascade  -- Supabase
);

-- Freine les envois en rafale
create table public.limites (
  cle    text not null,
  heure  timestamptz not null,
  nombre integer not null,
  primary key (cle, heure)
);

create function public.numeroter_demande() returns trigger
language plpgsql set search_path = '' as $$
declare
  j date := (now() at time zone 'Europe/Brussels')::date;
  n integer;
begin
  insert into public.compteurs as c (jour, dernier) values (j, 1)
  on conflict (jour) do update set dernier = c.dernier + 1
  returning dernier into n;
  new.numero := to_char(j, 'YYMMDD') || '-' || lpad(n::text, greatest(3, length(n::text)), '0');
  return new;
end $$;
create trigger numeroter before insert on public.demandes
  for each row execute function public.numeroter_demande();

create function public.dater_demande() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifiee_le := now();
  return new;
end $$;
create trigger dater before update on public.demandes
  for each row execute function public.dater_demande();

-- Compte un essai et répond « vrai » tant que le maximum par heure n'est pas dépassé.
create function public.sous_la_limite(p_cle text, p_maximum integer) returns boolean
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  delete from public.limites where heure < now() - interval '1 day';
  insert into public.limites as l (cle, heure, nombre) values (p_cle, date_trunc('hour', now()), 1)
  on conflict (cle, heure) do update set nombre = l.nombre + 1
  returning nombre into n;
  return n <= p_maximum;
end $$;

-- Supabase : personne ne lit ces tables depuis un navigateur. Seule la fonction « reservations » y accède.
alter table public.demandes  enable row level security;
alter table public.compteurs enable row level security;
alter table public.comite    enable row level security;
alter table public.limites   enable row level security;
revoke all on public.demandes, public.compteurs, public.comite, public.limites from anon, authenticated;
grant select, insert, update, delete on public.demandes, public.compteurs, public.comite, public.limites to service_role;
revoke execute on function public.numeroter_demande(), public.dater_demande(), public.sous_la_limite(text, integer) from public, anon, authenticated;
grant execute on function public.numeroter_demande(), public.dater_demande(), public.sous_la_limite(text, integer) to service_role;
