import { createClient } from '@supabase/supabase-js';
import './style.css';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
const root = document.querySelector('#app');
const supabase = url && key && !url.includes('your-project-ref') && !key.includes('your_key') ? createClient(url, key) : null;
const state = { session: null, profile: null, event: null, zones: [], tab: 'home', message: '', error: false };

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const euro = (amount = 0) => new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' }).format(Number(amount));
const dayName = (value) => ({ saturday: 'Samedi', sunday: 'Dimanche', both: 'Deux jours' })[value] || value;
const announce = (message, error = false) => { state.message = message; state.error = error; render(); };
const banner = () => state.message ? `<div class="notice ${state.error ? 'error' : ''}" role="status">${escapeHtml(state.message)}</div>` : '';
const roleLabel = { exhibitor: 'Brocanteur', staff: 'Staff', admin: 'Administration' };

function render() {
  root.innerHTML = `
    <div class="top">48e Brocante de Temploux · 21 & 22 août 2027</div>
    <div class="shell">
      <header class="head">
        <a class="brand" href="/" aria-label="Accueil Brocante de Temploux"><span class="mark">T</span><span>Brocante de Temploux<small>La grande trouvaille</small></span></a>
        <div class="head-actions">${state.session ? `<span class="muted" style="font-size:11px">${escapeHtml(state.profile?.first_name || state.session.user.email)} · ${escapeHtml(roleLabel[state.profile?.role] || 'Compte')}</span><button class="btn secondary" id="signout">Se déconnecter</button>` : `<button class="btn secondary" id="show-auth">Se connecter</button>`}</div>
      </header>
      <section class="hero"><div class="eyebrow">Espace brocanteur · staff · organisation</div><h1>Le bon emplacement,<br>au bon endroit.</h1><p>Gère ton profil, réserve un emplacement ou choisis une mission. L’organisation suit les inscriptions et les affectations depuis son espace sécurisé.</p></section>
      ${banner()}
      <main id="view">${state.session ? (state.profile ? renderPortal() : renderProfileError()) : renderAuth()}</main>
      <footer class="foot">Brocante de Temploux · Les données de ce portail sont protégées par les droits de compte. Le paiement en ligne n’est pas activé.</footer>
    </div>`;
  bindCommon();
  if (state.session) bindPortal(); else bindAuth();
}

function renderAuth() {
  return `<section class="panel"><h2>Accéder à mon espace</h2><p>Les comptes sont personnels. Un nom, un prénom, un e-mail et un téléphone sont requis pour créer un compte.</p>
    <div class="tabs"><button class="tab active" data-auth-mode="login">Connexion</button><button class="tab" data-auth-mode="signup">Créer un compte</button></div>
    <form id="auth-form"><div class="form-grid" id="signup-fields" hidden>
      <div class="field"><label for="first">Prénom</label><input id="first" name="first_name" autocomplete="given-name" required></div>
      <div class="field"><label for="last">Nom</label><input id="last" name="last_name" autocomplete="family-name" required></div>
      <div class="field"><label for="phone">Téléphone</label><input id="phone" name="phone" type="tel" autocomplete="tel" required></div>
      <div class="field"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <div class="field full"><label for="password">Mot de passe (8 caractères minimum)</label><input id="password" name="password" type="password" minlength="8" autocomplete="new-password" required></div>
    </div>
    <div class="form-grid" id="login-fields">
      <div class="field full"><label for="login-email">Adresse e-mail</label><input id="login-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field full"><label for="login-password">Mot de passe</label><input id="login-password" name="password" type="password" autocomplete="current-password" required></div>
    </div>
    <div class="toolbar"><small class="muted" id="auth-hint">Les réservations se font depuis un compte brocanteur.</small><button class="btn" id="auth-submit">Se connecter</button></div></form>
    <div class="notice info">Un nouveau compte reçoit le rôle brocanteur. L’organisation attribue séparément les rôles staff et administrateur.</div>
  </section>`;
}

function renderPortal() {
  const role = state.profile?.role || 'exhibitor';
  const tabs = role === 'admin'
    ? [['home', 'Inscriptions'], ['zones', 'Zones & stands'], ['missions', 'Missions staff'], ['reports', 'Rapports']]
    : role === 'staff' ? [['home', 'Mes missions'], ['profile', 'Mon profil']] : [['home', 'Mes réservations'], ['book', 'Réserver'], ['profile', 'Mon profil']];
  return `<section class="panel">
    <div class="toolbar"><div><h2>Bonjour ${escapeHtml(state.profile?.first_name || '')}</h2><p>Code brocanteur : <strong>${escapeHtml(state.profile?.exhibitor_code || '—')}</strong></p></div></div>
    <nav class="tabs">${tabs.map(([id, name]) => `<button class="tab ${state.tab === id ? 'active' : ''}" data-tab="${id}">${name}</button>`).join('')}</nav>
    <div id="portal-content"><div class="empty">Chargement de tes informations…</div></div>
  </section>`;
}

function renderProfileError() {
  return `<section class="panel"><h2>Compte connecté, profil introuvable</h2><p>${escapeHtml(state.message || 'Le profil associé à ce compte n’a pas pu être chargé.')}</p><p>Vérifie que la migration Supabase a bien été exécutée et que le compte apparaît dans <strong>public.profiles</strong>.</p><button class="btn secondary" id="signout">Se déconnecter</button></section>`;
}

function bindCommon() {
  document.querySelector('#show-auth')?.addEventListener('click', () => document.querySelector('#login-email')?.focus());
  document.querySelector('#signout')?.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) announce(error.message, true); else { state.session = null; state.profile = null; state.tab = 'home'; state.message = 'Tu es déconnecté.'; render(); }
  });
}

function bindAuth() {
  let mode = 'login';
  document.querySelectorAll('#signup-fields input').forEach((input) => { input.disabled = true; });
  document.querySelectorAll('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => {
    mode = button.dataset.authMode;
    document.querySelectorAll('[data-auth-mode]').forEach((item) => item.classList.toggle('active', item === button));
    document.querySelector('#signup-fields').hidden = mode !== 'signup';
    document.querySelector('#login-fields').hidden = mode === 'signup';
    document.querySelectorAll('#signup-fields input').forEach((input) => { input.disabled = mode !== 'signup'; });
    document.querySelectorAll('#login-fields input').forEach((input) => { input.disabled = mode === 'signup'; });
    document.querySelector('#auth-submit').textContent = mode === 'signup' ? 'Créer mon compte' : 'Se connecter';
    document.querySelector('#auth-hint').textContent = mode === 'signup' ? 'Le rôle brocanteur sera attribué par défaut.' : 'Retrouve les informations liées à ton compte.';
  }));
  document.querySelector('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    state.message = ''; state.error = false;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    let result;
    if (mode === 'signup') {
      result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/espace.html`, data: { first_name: String(form.get('first_name')).trim(), last_name: String(form.get('last_name')).trim(), phone: String(form.get('phone')).trim() } } });
      if (!result.error && !result.data.session) { announce('Compte créé. Vérifie ta boîte e-mail pour confirmer ton adresse avant de te connecter.'); return; }
    } else result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) { announce(result.error.message, true); return; }
    state.session = result.data.session;
    try {
      await loadProfile();
      state.message = mode === 'signup' ? 'Ton compte est créé.' : 'Connexion réussie.';
      state.error = false;
    } catch (profileError) {
      state.profile = null;
      state.message = `La connexion a réussi, mais le profil n’a pas pu être chargé : ${profileError.message}`;
      state.error = true;
    }
    render();
  });
}

function bindPortal() {
  document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => { state.tab = button.dataset.tab; state.message = ''; render(); loadPortalView(); }));
  loadPortalView();
}

async function loadPortalView() {
  const target = document.querySelector('#portal-content');
  if (!target) return;
  try {
    if (state.profile?.role === 'admin') {
      if (state.tab === 'zones') return await renderAdminZones(target);
      if (state.tab === 'missions') return await renderAdminMissions(target);
      if (state.tab === 'reports') return await renderAdminReports(target);
      return await renderAdminReservations(target);
    }
    if (state.profile?.role === 'staff') {
      if (state.tab === 'profile') return renderProfile(target);
      return await renderStaff(target);
    }
    if (state.tab === 'book') return await renderBooking(target);
    if (state.tab === 'profile') return renderProfile(target);
    return await renderMyReservations(target);
  } catch (error) {
    target.innerHTML = `<div class="notice error">Impossible de charger les données : ${escapeHtml(error.message)}. Vérifie que la migration Supabase est appliquée.</div>`;
  }
}

async function loadProfile() {
  const { data, error } = await supabase.from('profiles').select('id,email,first_name,last_name,phone,role,exhibitor_code').single();
  if (error) throw error;
  state.profile = data;
}

function renderProfile(target) {
  target.innerHTML = `<h2>Mon profil</h2><p>Identifiant brocanteur : <strong>${escapeHtml(state.profile.exhibitor_code)}</strong></p>
    <form id="profile-form" class="form-grid"><div class="field"><label>Prénom</label><input name="first_name" value="${escapeHtml(state.profile.first_name)}" required></div><div class="field"><label>Nom</label><input name="last_name" value="${escapeHtml(state.profile.last_name)}" required></div><div class="field"><label>E-mail</label><input value="${escapeHtml(state.profile.email)}" disabled></div><div class="field"><label>Téléphone</label><input name="phone" type="tel" value="${escapeHtml(state.profile.phone)}" required></div><div class="field full"><button class="btn">Enregistrer</button></div></form>`;
  target.querySelector('#profile-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const { error } = await supabase.from('profiles').update({ first_name: String(data.get('first_name')).trim(), last_name: String(data.get('last_name')).trim(), phone: String(data.get('phone')).trim() }).eq('id', state.profile.id);
    if (error) return announce(error.message, true);
    await loadProfile(); announce('Profil mis à jour.');
  });
}

async function loadEventOptions() {
  const { data: events, error: eventError } = await supabase.from('events').select('id,edition,title,starts_on,ends_on,registration_open').order('edition', { ascending: false });
  if (eventError) throw eventError;
  state.event = events?.[0] || null;
  if (!state.event) { state.zones = []; return; }
  const { data: zones, error: zoneError } = await supabase.from('zones').select('id,code,name,address,unit,price_saturday,price_sunday,price_both,capacity_units,single_day_only').eq('event_id', state.event.id).eq('active', true).order('sort_order');
  if (zoneError) throw zoneError;
  state.zones = zones || [];
}

async function renderBooking(target) {
  await loadEventOptions();
  if (!state.event || !state.event.registration_open) {
    target.innerHTML = `<h2>Les réservations ne sont pas encore ouvertes</h2><p>La prochaine édition configurée est ${escapeHtml(state.event?.title || 'à définir')}. L’organisation ouvrira les réservations quand les zones, tarifs et disponibilités seront prêts.</p><div class="notice info">Les tarifs des éditions précédentes ne sont pas réutilisés automatiquement. Ils doivent être confirmés et configurés pour chaque édition.</div>`; return;
  }
  if (!state.zones.length) { target.innerHTML = '<h2>Aucune zone disponible</h2><p>L’organisation doit ajouter les rues et les zones à cette édition avant de pouvoir réserver.</p>'; return; }
  target.innerHTML = `<h2>Réserver un emplacement · ${escapeHtml(state.event.title)}</h2><p>La demande est enregistrée sans paiement. L’équipe confirme ensuite l’attribution de l’emplacement.</p>
    <form id="booking-form" class="form-grid"><div class="field full"><label for="zone">Zone / rue</label><select id="zone" name="zone_id" required></select></div>
    <div class="field"><label for="day">Durée</label><select name="booking_day" id="day"><option value="both">Samedi et dimanche</option><option value="saturday">Samedi uniquement</option><option value="sunday">Dimanche uniquement</option></select></div>
    <div class="field"><label for="quantity">Surface ou longueur</label><input id="quantity" name="quantity" type="number" min="1" step="0.5" required value="12"></div>
    <div class="field full"><div class="notice" id="quote">Choisis une zone et une durée pour voir l’estimation.</div></div>
    <div class="field full"><button class="btn">Envoyer ma demande</button></div></form>`;
  const form = target.querySelector('#booking-form');
  const updateZones = () => {
    const day = form.booking_day.value;
    const allowed = state.zones.filter((zone) => day === 'both' ? !zone.single_day_only : zone.single_day_only);
    form.zone_id.innerHTML = allowed.map((zone) => `<option value="${zone.id}">${escapeHtml(zone.code)} · ${escapeHtml(zone.name)} — ${escapeHtml(zone.address)} (${escapeHtml(zone.unit === 'm2' ? 'm²' : 'm')})</option>`).join('');
    if (!allowed.length) form.zone_id.innerHTML = '<option value="">Aucune zone configurée pour cette durée</option>';
    refreshQuote();
  };
  const refreshQuote = () => {
    const zone = state.zones.find((item) => item.id === form.zone_id.value);
    const rate = form.booking_day.value === 'saturday' ? zone?.price_saturday : form.booking_day.value === 'sunday' ? zone?.price_sunday : zone?.price_both;
    target.querySelector('#quote').textContent = zone ? `Estimation : ${euro(Number(rate || 0) * Number(form.quantity.value || 0))}. Facturation en ${zone.unit === 'm2' ? 'm²' : 'mètre linéaire'}; le prix final sera confirmé par l’organisation.` : 'Choisis une zone.';
  };
  form.zone_id.addEventListener('change', refreshQuote); form.booking_day.addEventListener('change', updateZones); form.quantity.addEventListener('input', refreshQuote); updateZones();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { data, error } = await supabase.rpc('submit_reservation', { p_event_id: state.event.id, p_zone_id: form.zone_id.value, p_booking_day: form.booking_day.value, p_quantity: Number(form.quantity.value) });
    if (error) return announce(error.message, true);
    const item = Array.isArray(data) ? data[0] : data;
    state.tab = 'home'; announce(`Demande enregistrée. Ton numéro de réservation est ${item.reservation_code}.`); render();
  });
}

async function renderMyReservations(target) {
  const { data, error } = await supabase.from('reservations').select('id,reservation_code,exhibitor_code,booking_day,quantity,unit,amount,status,created_at,zone:zones(code,name,address),stand:stands(code,description,map_x,map_y)').order('created_at', { ascending: false });
  if (error) throw error;
  if (!data?.length) { target.innerHTML = `<div class="empty">Tu n’as pas encore de réservation.<br><button class="btn" style="margin-top:12px" data-go-book>Réserver un emplacement</button></div>`; target.querySelector('[data-go-book]')?.addEventListener('click', () => { state.tab = 'book'; render(); }); return; }
  target.innerHTML = `<h2>Mes réservations</h2><p>Présente ton code brocanteur à l’équipe pour retrouver rapidement ton dossier.</p><div class="table-wrap"><table class="table"><thead><tr><th>Référence</th><th>Zone</th><th>Stand attribué</th><th>Durée</th><th>Quantité</th><th>Montant</th><th>État</th></tr></thead><tbody>${data.map((item) => `<tr><td><strong>${escapeHtml(item.reservation_code)}</strong><br><small>${escapeHtml(item.exhibitor_code)}</small></td><td>${escapeHtml(item.zone?.code || '')} · ${escapeHtml(item.zone?.name || '')}<br><small>${escapeHtml(item.zone?.address || '')}</small></td><td>${item.stand ? `<strong>${escapeHtml(item.stand.code)}</strong><br>${escapeHtml(item.stand.description || '')}` : 'À attribuer'}</td><td>${dayName(item.booking_day)}</td><td>${item.quantity} ${item.unit === 'm2' ? 'm²' : 'm'}</td><td>${euro(item.amount)}</td><td><span class="badge">${escapeHtml(item.status)}</span></td></tr>`).join('')}</tbody></table></div><div class="map-note"><div><strong>Plan précis de ton emplacement</strong>Il sera affiché ici après import du plan officiel et attribution d’un stand par l’organisation.</div></div>`;
}

async function renderStaff(target) {
  await loadEventOptions();
  if (!state.event) { target.innerHTML = '<div class="empty">Aucune édition disponible pour le moment.</div>'; return; }
  const { data: missions, error } = await supabase.rpc('list_staff_mission_availability', { p_event_id: state.event.id });
  if (error) throw error;
  const { data: own, error: ownError } = await supabase.from('staff_assignments').select('id,mission:staff_missions(code,title,location,starts_at,ends_at)').order('created_at');
  if (ownError) throw ownError;
  target.innerHTML = `<h2>Mes missions</h2><p>Choisis une mission disponible. Une place ne peut être attribuée qu’une fois.</p>${own?.length ? `<div class="notice">Tu es inscrit(e) à : ${own.map((item) => `${escapeHtml(item.mission?.title)} — ${escapeHtml(item.mission?.location)}`).join(' · ')}</div>` : ''}<div class="grid">${(missions || []).map((item) => { const taken = Number(item.assigned_count || 0); const full = item.capacity != null && taken >= item.capacity; return `<article class="card"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.location)}<br>${new Date(item.starts_at).toLocaleString('fr-BE')} — ${new Date(item.ends_at).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' })}<br>${taken}${item.capacity == null ? '' : ` / ${item.capacity}`} places</small><button class="btn" data-join="${item.id}" ${full ? 'disabled' : ''}>${full ? 'Mission complète' : 'Choisir cette mission'}</button></article>`; }).join('') || '<div class="empty">Aucune mission ouverte pour le moment.</div>'}</div>`;
  target.querySelectorAll('[data-join]').forEach((button) => button.addEventListener('click', async () => { const { error: joinError } = await supabase.rpc('join_staff_mission', { p_mission_id: button.dataset.join }); if (joinError) return announce(joinError.message, true); announce('Mission ajoutée à ton espace.'); await loadPortalView(); }));
}

async function renderAdminReservations(target) {
  const [{ data, error }, { data: allStands, error: standsError }] = await Promise.all([
    supabase.from('reservations').select('id,reservation_code,exhibitor_code,booking_day,quantity,unit,amount,status,created_at,owner:profiles!reservations_owner_id_fkey(first_name,last_name,email,phone),zone:zones(id,code,name,address),stand:stands(id,code)').order('created_at', { ascending: false }),
    supabase.from('stands').select('id,zone_id,code').eq('active', true),
  ]);
  if (error) throw error;
  if (standsError) throw standsError;
  const active = (data || []).filter((item) => item.status !== 'cancelled');
  const expected = active.reduce((sum, item) => sum + Number(item.amount), 0);
  const paid = active.filter((item) => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount), 0);
  target.innerHTML = `<div class="toolbar"><div><h2>Inscriptions</h2><p>Les demandes, coordonnées, codes brocanteurs et affectations.</p></div><div class="footer-actions"><button class="btn secondary" id="export-reservations">CSV brocanteurs</button><button class="btn secondary" onclick="window.print()">Imprimer / PDF</button></div></div>
    <div class="stat-grid"><div class="stat"><small>Demandes actives</small><strong>${active.length}</strong></div><div class="stat"><small>Recettes prévues</small><strong>${euro(expected)}</strong></div><div class="stat"><small>Marquées payées</small><strong>${euro(paid)}</strong></div></div>
    <div class="field" style="max-width:360px;margin:12px 0"><label for="reservation-search">Rechercher par code, nom ou e-mail</label><input id="reservation-search" type="search" placeholder="BT-…"></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Code brocanteur</th><th>Nom / coordonnées</th><th>Zone</th><th>Stand attribué</th><th>Durée / quantité</th><th>Montant</th><th>État</th></tr></thead><tbody>${(data || []).map((item) => `<tr><td><strong>${escapeHtml(item.exhibitor_code)}</strong><br><small>${escapeHtml(item.reservation_code)}</small></td><td>${escapeHtml(item.owner?.first_name)} ${escapeHtml(item.owner?.last_name)}<br><small>${escapeHtml(item.owner?.email)} · ${escapeHtml(item.owner?.phone)}</small></td><td>${escapeHtml(item.zone?.code)} · ${escapeHtml(item.zone?.name)}<br><small>${escapeHtml(item.zone?.address)}</small></td><td><select data-stand="${item.id}" aria-label="Stand de ${escapeHtml(item.reservation_code)}"><option value="">À attribuer</option>${(allStands || []).filter((stand) => stand.zone_id === item.zone?.id).map((stand) => `<option value="${stand.id}" ${stand.id === item.stand?.id ? 'selected' : ''}>${escapeHtml(stand.code)}</option>`).join('')}</select></td><td>${dayName(item.booking_day)} · ${item.quantity} ${item.unit === 'm2' ? 'm²' : 'm'}</td><td>${euro(item.amount)}</td><td><select data-status="${item.id}" aria-label="État de ${escapeHtml(item.reservation_code)}">${['submitted','confirmed','paid','cancelled'].map((status) => `<option value="${status}" ${item.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></td></tr>`).join('') || '<tr><td colspan="7">Aucune réservation enregistrée.</td></tr>'}</tbody></table></div>`;
  target.querySelectorAll('[data-status]').forEach((select) => select.addEventListener('change', async () => { const { error: updateError } = await supabase.from('reservations').update({ status: select.value }).eq('id', select.dataset.status); if (updateError) announce(updateError.message, true); else announce('État de la réservation mis à jour.'); }));
  target.querySelectorAll('[data-stand]').forEach((select) => select.addEventListener('change', async () => { const { error: updateError } = await supabase.from('reservations').update({ stand_id: select.value || null }).eq('id', select.dataset.stand); if (updateError) announce(updateError.message, true); else announce('Stand attribué.'); }));
  target.querySelector('#reservation-search').addEventListener('input', (event) => { const term = event.target.value.trim().toLocaleLowerCase('fr'); target.querySelectorAll('tbody tr').forEach((row) => { row.hidden = term && !row.textContent.toLocaleLowerCase('fr').includes(term); }); });
  target.querySelector('#export-reservations').addEventListener('click', () => downloadCsv('inscriptions-temploux.csv', [['Code brocanteur','Réservation','Prénom','Nom','E-mail','Téléphone','Zone','Adresse','Stand','Jour','Quantité','Unité','Montant','État'], ...(data || []).map((item) => [item.exhibitor_code,item.reservation_code,item.owner?.first_name,item.owner?.last_name,item.owner?.email,item.owner?.phone,item.zone?.name,item.zone?.address,item.stand?.code,dayName(item.booking_day),item.quantity,item.unit,item.amount,item.status])]));
}

async function renderAdminZones(target) {
  const { data: events, error: eventError } = await supabase.from('events').select('id,edition,title,registration_open').order('edition', { ascending: false });
  if (eventError) throw eventError;
  const { data: zones, error: zoneError } = await supabase.from('zones').select('id,event_id,code,name,address,unit,price_saturday,price_sunday,price_both,capacity_units,single_day_only,active,stands(id,code,description,capacity_units)').order('sort_order');
  if (zoneError) throw zoneError;
  target.innerHTML = `<h2>Éditions, zones et stands</h2><p>Ajoute les rues et les stands à partir du plan validé par l’organisation. Les coordonnées de carte peuvent être renseignées quand le plan numérique est prêt.</p>
    <div class="grid">${(events || []).map((event) => `<article class="card"><strong>${event.edition} · ${escapeHtml(event.title)}</strong><small>État des réservations : ${event.registration_open ? 'ouvert' : 'fermé'}</small><button class="btn ${event.registration_open ? 'danger' : ''}" data-toggle-event="${event.id}" data-open="${event.registration_open}">${event.registration_open ? 'Fermer les réservations' : 'Ouvrir les réservations'}</button></article>`).join('')}</div>
    <form id="zone-form" class="panel" style="padding:15px;margin:12px 0"><h3>Ajouter une zone</h3><div class="form-grid"><div class="field"><label>Édition</label><select name="event_id">${(events || []).map((event) => `<option value="${event.id}">${event.edition} · ${escapeHtml(event.title)}</option>`).join('')}</select></div><div class="field"><label>Code</label><input name="code" required placeholder="A-01"></div><div class="field"><label>Nom de la zone</label><input name="name" required placeholder="Circuit / secteur"></div><div class="field"><label>Rue ou adresse</label><input name="address" required></div><div class="field"><label>Unité</label><select name="unit"><option value="m2">m²</option><option value="meter">mètre linéaire</option></select></div><div class="field"><label>Capacité totale (facultatif)</label><input name="capacity_units" type="number" step="0.5" min="0"></div><div class="field full"><label><input name="single_day_only" type="checkbox"> Circuit réservé aux réservations d’un seul jour</label></div>${[['price_saturday','Prix samedi / unité'],['price_sunday','Prix dimanche / unité'],['price_both','Prix deux jours / unité']].map(([name,label]) => `<div class="field"><label>${label}</label><input name="${name}" type="number" step="0.01" min="0" required value="0"></div>`).join('')}</div><p><button class="btn">Ajouter la zone</button></p></form>
    <div class="grid">${(zones || []).map((zone) => `<article class="card"><strong>${escapeHtml(zone.code)} · ${escapeHtml(zone.name)}</strong><small>${escapeHtml(zone.address)}<br>${zone.unit === 'm2' ? 'm²' : 'm'} · 1j samedi ${euro(zone.price_saturday)} · dimanche ${euro(zone.price_sunday)} · 2j ${euro(zone.price_both)}<br>${zone.single_day_only ? 'Circuit 1 jour · ' : ''}${zone.stands?.length || 0} stands · ${zone.active ? 'active' : 'inactive'}</small></article>`).join('') || '<div class="empty">Aucune zone. Ajoute les rues et tarifs confirmés pour commencer.</div>'}</div>
    <form id="stand-form" class="panel" style="padding:15px;margin-top:14px"><h3>Ajouter un stand</h3><div class="form-grid"><div class="field"><label>Zone</label><select name="zone_id">${(zones || []).map((zone) => `<option value="${zone.id}">${escapeHtml(zone.code)} · ${escapeHtml(zone.name)}</option>`).join('')}</select></div><div class="field"><label>Code stand</label><input name="code" required placeholder="A-01-001"></div><div class="field"><label>Description (facultatif)</label><input name="description"></div><div class="field"><label>Capacité (facultatif)</label><input name="capacity_units" type="number" min="0" step="0.5"></div></div><p><button class="btn" ${(zones || []).length ? '' : 'disabled'}>Ajouter le stand</button></p></form>
    <div class="notice info">L’ouverture d’une édition nécessite au moins une zone active avec des tarifs validés. L’ouverture se fait ensuite depuis Supabase tant que l’écran d’administration des éditions n’est pas ajouté.</div>`;
  target.querySelector('#zone-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const payload = Object.fromEntries(data.entries()); payload.single_day_only = form.elements.single_day_only.checked; payload.price_saturday = Number(payload.price_saturday); payload.price_sunday = Number(payload.price_sunday); payload.price_both = Number(payload.price_both); payload.capacity_units = payload.capacity_units ? Number(payload.capacity_units) : null; const { error } = await supabase.from('zones').insert(payload); if (error) return announce(error.message, true); announce('Zone ajoutée.'); await loadPortalView(); });
  target.querySelector('#stand-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const payload = Object.fromEntries(form.entries()); payload.capacity_units = payload.capacity_units ? Number(payload.capacity_units) : null; const { error } = await supabase.from('stands').insert(payload); if (error) return announce(error.message, true); announce('Stand ajouté.'); await loadPortalView(); });
  target.querySelectorAll('[data-toggle-event]').forEach((button) => button.addEventListener('click', async () => {
    const opening = button.dataset.open !== 'true';
    const hasZone = (zones || []).some((zone) => zone.event_id === button.dataset.toggleEvent && zone.active && Number(zone.price_saturday) + Number(zone.price_sunday) + Number(zone.price_both) > 0);
    if (opening && !hasZone) return announce('Ajoute d’abord une zone active avec les tarifs validés pour cette édition.', true);
    const { error: updateError } = await supabase.from('events').update({ registration_open: opening }).eq('id', button.dataset.toggleEvent);
    if (updateError) return announce(updateError.message, true);
    announce(opening ? 'Les réservations sont ouvertes.' : 'Les réservations sont fermées.'); await loadPortalView();
  }));
}

async function renderAdminMissions(target) {
  const { data: events, error: eventError } = await supabase.from('events').select('id,edition,title').order('edition', { ascending: false });
  if (eventError) throw eventError;
  const { data: missions, error } = await supabase.from('staff_missions').select('id,code,title,location,starts_at,ends_at,capacity,active,assignments:staff_assignments(id,profile:profiles(first_name,last_name,email,phone))').order('starts_at');
  if (error) throw error;
  const { data: staffProfiles, error: profileError } = await supabase.from('profiles').select('id,exhibitor_code,first_name,last_name,email,phone').eq('role', 'staff').order('last_name');
  if (profileError) throw profileError;
  const assignmentsFor = (person) => (missions || []).flatMap((mission) => (mission.assignments || []).filter((assignment) => assignment.profile?.email === person.email).map(() => `${mission.code} · ${mission.title}`));
  target.innerHTML = `<h2>Équipes et missions staff</h2><form id="mission-form" class="panel" style="padding:15px;margin:12px 0"><h3>Créer une mission</h3><div class="form-grid"><div class="field"><label>Édition</label><select name="event_id">${(events || []).map((event) => `<option value="${event.id}">${event.edition} · ${escapeHtml(event.title)}</option>`).join('')}</select></div><div class="field"><label>Code</label><input name="code" required placeholder="ACCUEIL-SAM"></div><div class="field"><label>Mission</label><input name="title" required placeholder="Accueil visiteurs"></div><div class="field"><label>Lieu</label><input name="location" required></div><div class="field"><label>Début</label><input name="starts_at" type="datetime-local" required></div><div class="field"><label>Fin</label><input name="ends_at" type="datetime-local" required></div><div class="field"><label>Places disponibles</label><input name="capacity" type="number" min="1"></div></div><p><button class="btn">Créer la mission</button></p></form>
    <div class="table-wrap"><table class="table"><thead><tr><th>Mission</th><th>Lieu / horaire</th><th>Inscrits</th><th>Liste staff</th></tr></thead><tbody>${(missions || []).map((mission) => `<tr><td><strong>${escapeHtml(mission.code)} · ${escapeHtml(mission.title)}</strong></td><td>${escapeHtml(mission.location)}<br><small>${new Date(mission.starts_at).toLocaleString('fr-BE')} – ${new Date(mission.ends_at).toLocaleString('fr-BE')}</small></td><td>${mission.assignments?.length || 0}${mission.capacity == null ? '' : ` / ${mission.capacity}`}</td><td>${(mission.assignments || []).map((assignment) => `${escapeHtml(assignment.profile?.first_name)} ${escapeHtml(assignment.profile?.last_name)} (${escapeHtml(assignment.profile?.phone)})`).join('<br>') || '—'}</td></tr>`).join('') || '<tr><td colspan="4">Aucune mission configurée.</td></tr>'}</tbody></table></div>
    <div class="toolbar"><h3 style="font:600 22px Fraunces,serif;margin:23px 0 10px">Répertoire complet du staff</h3><button class="btn secondary" id="export-staff">Exporter le répertoire staff CSV</button></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Code brocanteur</th><th>Nom</th><th>E-mail</th><th>Téléphone</th><th>Missions</th></tr></thead><tbody>${(staffProfiles || []).map((person) => `<tr><td>${escapeHtml(person.exhibitor_code)}</td><td>${escapeHtml(person.first_name)} ${escapeHtml(person.last_name)}</td><td>${escapeHtml(person.email)}</td><td>${escapeHtml(person.phone)}</td><td>${assignmentsFor(person).map(escapeHtml).join('<br>') || 'Sans affectation'}</td></tr>`).join('') || '<tr><td colspan="5">Aucun compte staff créé.</td></tr>'}</tbody></table></div>`;
  target.querySelector('#mission-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const payload = Object.fromEntries(form.entries()); payload.starts_at = new Date(payload.starts_at).toISOString(); payload.ends_at = new Date(payload.ends_at).toISOString(); payload.capacity = payload.capacity ? Number(payload.capacity) : null; const { error: insertError } = await supabase.from('staff_missions').insert(payload); if (insertError) return announce(insertError.message, true); announce('Mission créée.'); await loadPortalView(); });
  target.querySelector('#export-staff').addEventListener('click', () => downloadCsv('repertoire-staff-temploux.csv', [['Code brocanteur','Prénom','Nom','E-mail','Téléphone','Missions'], ...(staffProfiles || []).map((person) => [person.exhibitor_code,person.first_name,person.last_name,person.email,person.phone,assignmentsFor(person).join(' | ')])]));
}

async function renderAdminReports(target) {
  const { data: reservations, error } = await supabase.from('reservations').select('amount,status,booking_day,quantity,unit,exhibitor_code,reservation_code,created_at,owner:profiles!reservations_owner_id_fkey(first_name,last_name,email,phone),zone:zones(code,name,address),stand:stands(code)').order('created_at', { ascending: false });
  if (error) throw error;
  const { data: staff, error: staffError } = await supabase.from('staff_assignments').select('created_at,profile:profiles(first_name,last_name,email,phone),mission:staff_missions(code,title,location,starts_at,ends_at)');
  if (staffError) throw staffError;
  const active = (reservations || []).filter((item) => item.status !== 'cancelled');
  const pending = active.filter((item) => item.status !== 'paid').reduce((sum, item) => sum + Number(item.amount), 0);
  const paid = active.filter((item) => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount), 0);
  target.innerHTML = `<h2>Rapports et prévision</h2><p>Les recettes prévues sont calculées à partir des demandes actives. Aucun paiement n’étant relié pour l’instant, “payé” est une mise à jour manuelle de l’administration.</p><div class="stat-grid"><div class="stat"><small>Demandes actives</small><strong>${active.length}</strong></div><div class="stat"><small>Reste à percevoir</small><strong>${euro(pending)}</strong></div><div class="stat"><small>Payé</small><strong>${euro(paid)}</strong></div></div><div class="footer-actions"><button class="btn" id="report-bookings">Télécharger inscriptions CSV</button><button class="btn secondary" id="report-staff">Télécharger staff CSV</button><button class="btn secondary" onclick="window.print()">Imprimer / PDF</button></div><p class="muted" style="font-size:11px;margin-top:18px">L’export PDF utilise la boîte d’impression du navigateur. Les dépenses ne sont pas encore modélisées dans la base.</p>`;
  target.querySelector('#report-bookings').addEventListener('click', () => downloadCsv('rapport-inscriptions-temploux.csv', [['Code brocanteur','Référence','Prénom','Nom','E-mail','Téléphone','Zone','Adresse','Stand','Jour','Quantité','Unité','Montant','État'], ...(reservations || []).map((item) => [item.exhibitor_code,item.reservation_code,item.owner?.first_name,item.owner?.last_name,item.owner?.email,item.owner?.phone,item.zone?.name,item.zone?.address,item.stand?.code,dayName(item.booking_day),item.quantity,item.unit,item.amount,item.status])]));
  target.querySelector('#report-staff').addEventListener('click', () => downloadCsv('rapport-staff-temploux.csv', [['Prénom','Nom','E-mail','Téléphone','Mission','Code','Lieu','Début','Fin'], ...(staff || []).map((item) => [item.profile?.first_name,item.profile?.last_name,item.profile?.email,item.profile?.phone,item.mission?.title,item.mission?.code,item.mission?.location,item.mission?.starts_at,item.mission?.ends_at])]));
}

function downloadCsv(filename, rows) {
  const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const content = '\ufeff' + rows.map((row) => row.map(quote).join(';')).join('\r\n');
  const link = document.createElement('a'); const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function boot() {
  if (!supabase) { root.innerHTML = '<main class="shell"><section class="panel"><h2>Configuration manquante</h2><p>Renseigne VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY dans un fichier .env.local, puis relance le site.</p></section></main>'; return; }
  const { data, error } = await supabase.auth.getSession();
  if (error) { announce(error.message, true); }
  state.session = data?.session || null;
  if (state.session) { try { await loadProfile(); } catch (profileError) { state.profile = null; state.message = `Compte connecté, mais profil applicatif introuvable : ${profileError.message}`; state.error = true; } }
  render();
  supabase.auth.onAuthStateChange((_event, session) => {
    state.session = session;
    queueMicrotask(async () => {
      if (session) { try { await loadProfile(); } catch (error) { state.profile = null; state.message = `Compte connecté, mais profil applicatif introuvable : ${error.message}`; state.error = true; } }
      else { state.profile = null; state.message = ''; state.error = false; }
      render();
    });
  });
}

boot();
