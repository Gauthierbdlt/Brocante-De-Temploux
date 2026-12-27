-- Le suivi du paiement : quand il a été demandé à l'exposant, et quand il est arrivé.
alter table public.demandes
  add column paiement_demande_le date,
  add column paye_le date;
