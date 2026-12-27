// Le seul fichier qui connaît Supabase. Pour une autre base de données, réécrivez ces fonctions.
import { createClient } from "npm:@supabase/supabase-js@2";

const lire = (nom: string) => Deno.env.get(nom) ?? "";
const cle = (dictionnaire: string, ancienne: string) =>
  lire(dictionnaire) ? JSON.parse(lire(dictionnaire)).default : lire(ancienne);

const adresse = lire("SUPABASE_URL");
const clePublique = cle("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const base = createClient(adresse, cle("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type Demande = Record<string, string | number | null>;

const VISIBLES = "numero,recue_le,modifiee_le,edition,langue,situation,prenom,nom,rue,numero_maison,code_postal,localite,gsm,telephone,email,tva,genre,jours,facade,profondeur,circuits,collections,laissez_passer,remarque,statut,zone,emplacement,montant,paiement_demande_le,paye_le,note";
const PAR_PAGE = 1000;

// deno-lint-ignore no-explicit-any
function verifier<T>({ data, error }: { data: T; error: any }): T {
  if (error) throw new Error(`Base de données : ${error.message}`);
  return data;
}

export async function sousLaLimite(quoi: string, maximum: number): Promise<boolean> {
  return verifier(await base.rpc("sous_la_limite", { p_cle: quoi, p_maximum: maximum }));
}

export async function trouverParReference(reference: string): Promise<Demande | null> {
  return verifier(await base.from("demandes").select(`${VISIBLES},envois`).eq("reference", reference).maybeSingle());
}

export async function trouver(numero: string): Promise<Demande | null> {
  return verifier(await base.from("demandes").select(VISIBLES).eq("numero", numero).maybeSingle());
}

export async function creer(demande: Demande, reference: string): Promise<string> {
  return verifier(await base.from("demandes").insert({ ...demande, reference }).select("numero").single())!.numero;
}

/** Renvoie « faux » si la demande n'existe pas. */
export async function modifier(numero: string, changements: Demande): Promise<boolean> {
  return verifier(await base.from("demandes").update(changements).eq("numero", numero).select("numero"))!.length > 0;
}

export async function supprimer(numero: string): Promise<boolean> {
  return verifier(await base.from("demandes").delete().eq("numero", numero).select("numero"))!.length > 0;
}

export async function lister(): Promise<Demande[]> {
  const toutes: Demande[] = [];
  for (;;) {
    const page = verifier(await base.from("demandes").select(VISIBLES).order("numero")
      .range(toutes.length, toutes.length + PAR_PAGE - 1)) as unknown as Demande[];
    toutes.push(...page);
    if (page.length < PAR_PAGE) return toutes;
  }
}

async function estDuComite(utilisateur: string): Promise<boolean> {
  return verifier(await base.from("comite").select("utilisateur").eq("utilisateur", utilisateur))!.length > 0;
}

/** Donne un jeton d'accès, ou « null » si l'adresse, le mot de passe ou les droits ne conviennent pas. */
export async function connecter(email: string, motDePasse: string): Promise<string | null> {
  const reponse = await fetch(`${adresse}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: clePublique, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: motDePasse }),
  });
  if (!reponse.ok) return null;
  const { access_token, user } = await reponse.json();
  return (await estDuComite(user.id)) ? access_token : null;
}

/** Renvoie « faux » si le mot de passe est refusé. Le jeton doit déjà être vérifié. */
export async function choisirMotDePasse(jeton: string, motDePasse: string): Promise<boolean> {
  const reponse = await fetch(`${adresse}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: clePublique, Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password: motDePasse }),
  });
  if (reponse.status >= 500) throw new Error(`Connexion : ${reponse.status}`);
  return reponse.ok;
}

export async function jetonValable(jeton: string): Promise<boolean> {
  if (!jeton) return false;
  const reponse = await fetch(`${adresse}/auth/v1/user`, {
    headers: { apikey: clePublique, Authorization: `Bearer ${jeton}` },
  });
  return reponse.ok && await estDuComite((await reponse.json()).id);
}
