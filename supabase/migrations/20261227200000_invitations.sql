-- Supabase : une personne invitée par « Send invitation » entre d'office dans le comité.
-- Seul l'administrateur du projet peut inviter. S'inscrire soi-même ne donne aucun accès.
create function public.accueillir_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comite (utilisateur) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function public.accueillir_invite() from public, anon, authenticated;

create trigger accueillir_invite after insert or update of invited_at on auth.users
  for each row when (new.invited_at is not null) execute function public.accueillir_invite();
