(function () {
  'use strict';
  var COLORS = ['#d64545', '#ef8a3c', '#f2c230', '#8bc34a', '#2e9e5b'];
  var EMO = ['😡', '🙁', '😐', '🙂', '😍'];
  var LABELS = ['Pas du tout', 'Peu', 'Moyen', 'Bien', 'Très bien'];
  var root = document.getElementById('root');
  var me = null, Q = null, timer = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(url, method, body) {
    return fetch(url, { method: method || 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && url !== '/api/login') { me = null; login(); throw new Error('auth'); } if (!r.ok) throw new Error(j.error || 'Erreur'); return j; }); });
  }
  function toast(m) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2600); }
  function colorOf(v) { return v == null ? '#cbd5e3' : v < 2.5 ? COLORS[0] : v < 3.25 ? COLORS[1] : v < 4 ? COLORS[2] : v < 4.5 ? COLORS[3] : COLORS[4]; }
  function emoOf(v) { return v == null ? '–' : EMO[Math.min(4, Math.max(0, Math.round(v) - 1))]; }
  function fmtDate(d) { if (!d) return ''; var p = d.slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function fmtDT(s) { if (!s) return ''; var d = new Date(s.replace(' ', 'T') + 'Z'); return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function num(v, d) { return v == null ? '–' : Number(v).toFixed(d == null ? 1 : d).replace('.', ','); }
  function scoreHtml(v) { return '<span class="score" style="color:' + colorOf(v) + '">' + emoOf(v) + ' ' + num(v) + '<small style="color:#64728a;font-weight:600">/5</small></span>'; }
  function barHtml(v) { return '<div class="bar"><i style="width:' + (v == null ? 0 : v / 5 * 100) + '%;background:' + colorOf(v) + '"></i></div>'; }
  function isAdmin() { return me && me.role === 'admin'; }

  // ------------------------------------------------------------ cadre
  function shell(active, inner) {
    root.innerHTML = '<div class="top"><div class="in"><div class="logo" id="logo" style="width:40px;height:40px;border-radius:11px;background:#ffc928;display:grid;place-items:center;font-size:24px;overflow:hidden">📮</div>' +
      '<div><div style="font-weight:800;line-height:1.1">Poste Tunisienne</div><div style="font-size:12px;opacity:.85">Évaluation des formations</div></div>' +
      '<nav><a href="#/" class="' + (active === 'dash' ? 'on' : '') + '">📊 Tableau de bord</a>' +
      (isAdmin() ? '<a href="#/new" class="' + (active === 'new' ? 'on' : '') + '">➕ Nouvelle session</a><a href="#/users" class="' + (active === 'users' ? 'on' : '') + '">👥 Utilisateurs</a>' : '') + '</nav>' +
      '<span class="who">' + esc(me.username) + ' · ' + (isAdmin() ? 'Administrateur' : 'Consultation') + '</span>' +
      '<button class="b g" id="pw">🔑</button><button class="b g" id="out">Déconnexion</button></div></div><div class="main" id="main">' + inner + '</div>';
    var img = new Image(); img.onload = function () { var l = document.getElementById('logo'); if (l) { l.innerHTML = ''; img.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#fff'; l.appendChild(img); } }; img.src = '/logo.png';
    document.getElementById('out').onclick = function () { api('/api/logout', 'POST').then(function () { me = null; login(); }); };
    document.getElementById('pw').onclick = changePw;
  }
  function changePw() {
    var cur = prompt('Mot de passe actuel :'); if (cur == null) return;
    var nw = prompt('Nouveau mot de passe (8 caractères minimum) :'); if (nw == null) return;
    api('/api/admin/password', 'POST', { current: cur, next: nw }).then(function () { toast('Mot de passe modifié ✔'); }).catch(function (e) { alert(e.message); });
  }

  // ------------------------------------------------------------ connexion
  function login(err) {
    clearInterval(timer);
    root.innerHTML = '<div class="login"><div class="card center"><div style="font-size:56px">📮</div><h1>Poste Tunisienne</h1><p class="muted" style="margin:0 0 6px">Tableau de bord – Évaluation des formations</p>' +
      '<input id="u" placeholder="Identifiant" autocomplete="username"><input id="p" type="password" placeholder="Mot de passe" autocomplete="current-password">' +
      (err ? '<div class="err">' + esc(err) + '</div>' : '') + '<button class="btn" id="go">Se connecter</button></div></div>';
    var go = function () {
      api('/api/login', 'POST', { username: document.getElementById('u').value, password: document.getElementById('p').value })
        .then(function (u) { me = u; route(); }).catch(function (e) { login(e.message); });
    };
    document.getElementById('go').onclick = go;
    document.getElementById('p').onkeydown = function (e) { if (e.key === 'Enter') go(); };
  }

  // ------------------------------------------------------------ tableau de bord
  function dashboard() {
    clearInterval(timer);
    var draw = function () {
      Promise.all([api('/api/admin/overview'), api('/api/admin/sessions')]).then(function (r) {
        var o = r[0], list = r[1], search = (document.getElementById('q') || {}).value || '', st = (document.getElementById('st') || {}).value || '';
        shell('dash',
          '<div class="head"><h1>Tableau de bord</h1><span class="live">Mise à jour automatique</span></div>' +
          '<div class="row" style="margin-top:14px">' +
          kpi(o.sessions, 'Sessions (' + o.open + ' ouvertes)') + kpi(o.responses, 'Évaluations reçues') +
          kpi(o.mean == null ? '–' : emoOf(o.mean) + ' ' + num(o.mean) + '/5', 'Note moyenne globale') +
          kpi(o.satisfaction == null ? '–' : o.satisfaction + ' %', 'Satisfaits (🙂/😍)') + '</div>' +
          '<div class="panel"><h3>Moyenne par thème (toutes sessions)</h3>' + catBars(o.categories) + '</div>' +
          '<div class="panel"><div class="head" style="margin-bottom:10px"><h3 style="margin:0">Sessions de formation</h3><div class="acts noprint">' +
          '<input id="q" placeholder="🔎 Rechercher…" value="' + esc(search) + '" style="padding:9px 12px;border:2px solid #dde5f0;border-radius:10px;font:inherit">' +
          '<select id="st" style="padding:9px;border:2px solid #dde5f0;border-radius:10px;font:inherit"><option value="">Toutes</option><option value="open"' + (st === 'open' ? ' selected' : '') + '>Ouvertes</option><option value="closed"' + (st === 'closed' ? ' selected' : '') + '>Clôturées</option></select>' +
          (isAdmin() ? '<button class="b y" onclick="location.hash=\'#/new\'">➕ Nouvelle session</button>' : '') + '</div></div><div class="tbl" id="tbl"></div></div>');
        var fill = function () {
          var s = document.getElementById('q').value.toLowerCase(), f = document.getElementById('st').value;
          var rows = list.filter(function (x) { return (!f || x.status === f) && (!s || [x.title, x.trainer, x.structure, x.location, x.code].join(' ').toLowerCase().indexOf(s) >= 0); });
          document.getElementById('tbl').innerHTML = rows.length ? '<table><thead><tr><th>Formation</th><th>Dates</th><th>Formateur</th><th>Réponses</th><th>Note</th><th>Satisfaction</th><th>État</th></tr></thead><tbody>' +
            rows.map(function (x) {
              var part = x.expected ? '<div class="bar" style="margin-top:4px"><i style="width:' + Math.min(100, x.n / x.expected * 100) + '%;background:#0a4a9e"></i></div>' : '';
              return '<tr class="click" data-id="' + x.id + '"><td><b>' + esc(x.title) + '</b><br><small class="muted">' + esc([x.structure, x.location].filter(Boolean).join(' · ')) + ' · code ' + x.code + '</small></td>' +
                '<td>' + (x.date_start ? fmtDate(x.date_start) : '–') + '</td><td>' + esc(x.trainer || '–') + '</td>' +
                '<td><b>' + x.n + '</b>' + (x.expected ? ' / ' + x.expected : '') + part + '</td><td>' + scoreHtml(x.mean) + '</td>' +
                '<td>' + (x.sat == null ? '–' : '<b>' + x.sat + ' %</b>') + '</td><td><span class="pill ' + x.status + '">' + (x.status === 'open' ? 'Ouverte' : 'Clôturée') + '</span></td></tr>';
            }).join('') + '</tbody></table>' : '<div class="empty">Aucune session' + (isAdmin() ? '. Créez la première avec « Nouvelle session ».' : '.') + '</div>';
          Array.prototype.forEach.call(document.querySelectorAll('tr.click'), function (tr) { tr.onclick = function () { location.hash = '#/s/' + tr.getAttribute('data-id'); }; });
        };
        document.getElementById('q').oninput = fill; document.getElementById('st').onchange = fill; fill();
      }).catch(function () {});
    };
    draw(); timer = setInterval(function () { var a = document.activeElement; if (!(a && a.id === 'q')) draw(); }, 20000);
  }
  function kpi(v, l) { return '<div class="kpi"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; }
  function catBars(cats) {
    return Q.categories.map(function (c) {
      var v = cats[c.id] != null && typeof cats[c.id] === 'object' ? cats[c.id].avg : cats[c.id];
      return '<div class="qrow" style="border:0;padding:7px 0"><div class="t"><span>' + c.icon + ' ' + esc(c.fr) + '</span><b style="color:' + colorOf(v) + '">' + emoOf(v) + ' ' + num(v) + '/5</b></div>' + barHtml(v).replace('min-width:80px', '') + '</div>';
    }).join('');
  }

  // ------------------------------------------------------------ détail d'une session
  function detail(id) {
    clearInterval(timer);
    var draw = function () {
      api('/api/admin/sessions/' + id).then(function (d) {
        var s = d.session, st = d.stats;
        var dates = s.date_start ? fmtDate(s.date_start) + (s.date_end && s.date_end !== s.date_start ? ' → ' + fmtDate(s.date_end) : '') : '';
        var tl = st.timeline.slice(-14), mx = Math.max.apply(null, [1].concat(tl.map(function (x) { return x.count; })));
        shell('dash',
          '<p><a href="#/" class="link" style="text-decoration:none">← Toutes les sessions</a></p>' +
          '<div class="head"><div><h1>' + esc(s.title) + ' <span class="pill ' + s.status + '">' + (s.status === 'open' ? 'Ouverte' : 'Clôturée') + '</span></h1>' +
          '<div class="muted" style="margin-top:4px">' + esc([s.structure, s.location, dates, s.trainer ? 'Formateur : ' + s.trainer : ''].filter(Boolean).join(' · ')) + '</div></div>' +
          '<div class="acts noprint"><a class="b g" style="text-decoration:none" href="/api/admin/sessions/' + s.id + '/export.csv">⬇️ Export CSV</a>' +
          (isAdmin() ? '<button class="b g" id="ed">✏️ Modifier</button><button class="b ' + (s.status === 'open' ? 'r' : 'y') + '" id="tg">' + (s.status === 'open' ? '🔒 Clôturer' : '🔓 Rouvrir') + '</button><button class="b r" id="del">🗑️</button>' : '') + '</div></div>' +
          '<div class="split" style="margin-top:16px"><div>' +
          '<div class="row"><div class="kpi"><div class="v">' + st.count + (s.expected ? '<small style="font-size:16px;color:#64728a"> / ' + s.expected + '</small>' : '') + '</div><div class="l">Évaluations' + (s.expected ? ' · participation ' + Math.round(st.count / s.expected * 100) + ' %' : '') + '</div></div>' +
          '<div class="kpi"><div class="v" style="color:' + colorOf(st.overall) + '">' + emoOf(st.overall) + ' ' + num(st.overall) + '</div><div class="l">Note moyenne /5</div></div>' +
          '<div class="kpi"><div class="v">' + (st.satisfaction == null ? '–' : st.satisfaction + ' %') + '</div><div class="l">Satisfaits (🙂/😍)</div></div></div>' +
          '<div class="panel"><h3>Résultats par thème</h3>' + catBars(st.categories) + '</div></div>' +
          '<div class="panel qrbox" style="margin-top:0"><h3>QR code d\'évaluation</h3><img src="/api/qr/' + s.code + '.svg?t=' + Date.now() + '" alt="QR code"><div class="code">' + s.code + '</div>' +
          '<div class="muted" style="font-size:12px;word-break:break-all">' + esc(s.url) + '</div>' +
          '<button class="b y" onclick="window.open(\'#/poster/' + s.id + '\',\'_blank\')">🖨️ Affiche à imprimer</button>' +
          '<a class="b g" style="display:block;text-decoration:none;margin-top:6px" href="/api/qr/' + s.code + '.png?size=1000&download=1">⬇️ Télécharger (PNG)</a>' +
          '<button class="b g" id="cp">🔗 Copier le lien</button></div></div>' +
          '<div class="panel"><h3>Détail par question</h3>' + Q.questions.map(function (q) {
            var r = st.questions[q.id], tot = r.dist.reduce(function (a, b) { return a + b; }, 0);
            var cat = Q.categories.filter(function (c) { return c.id === q.cat; })[0];
            return '<div class="qrow"><div class="t"><span>' + cat.icon + ' ' + esc(q.fr) + '</span><b style="color:' + colorOf(r.avg) + '">' + emoOf(r.avg) + ' ' + num(r.avg) + '</b></div><div class="stack" title="' + tot + ' réponses">' +
              r.dist.map(function (c, i) { return c ? '<i style="width:' + (c / tot * 100) + '%;background:' + COLORS[i] + '" title="' + EMO[i] + ' ' + LABELS[i] + ' : ' + c + '"></i>' : ''; }).join('') + '</div></div>';
          }).join('') + '<div class="legend">' + EMO.map(function (e, i) { return '<span><span style="display:inline-block;width:11px;height:11px;border-radius:3px;background:' + COLORS[i] + ';vertical-align:-1px"></span> ' + e + ' ' + LABELS[i] + '</span>'; }).join('') + '</div></div>' +
          (tl.length ? '<div class="panel"><h3>Évaluations reçues par jour</h3><div class="tl" style="margin-bottom:22px">' + tl.map(function (x) { return '<div style="height:' + Math.max(8, x.count / mx * 100) + '%" title="' + x.count + '"><span>' + fmtDate(x.day).slice(0, 5) + ' (' + x.count + ')</span></div>'; }).join('') + '</div></div>' : '') +
          '<div class="panel"><h3>💬 Commentaires (' + d.comments.length + ')</h3>' + (d.comments.length ? d.comments.map(function (c) {
            return '<div class="cm">' + esc(c.comment) + '<br><small>' + emoOf(c.mean) + ' ' + num(c.mean) + '/5 · ' + fmtDT(c.created_at) + '</small>' +
              (isAdmin() ? ' <a href="#" class="link noprint" data-r="' + c.id + '" style="font-size:12px;color:#a82c2c">supprimer</a>' : '') + '</div>';
          }).join('') : '<div class="empty">Aucun commentaire pour le moment.</div>') + '</div>');
        document.getElementById('cp').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(s.url) : Promise.reject()).then(function () { toast('Lien copié ✔'); }).catch(function () { prompt('Lien :', s.url); }); };
        if (isAdmin()) {
          document.getElementById('ed').onclick = function () { location.hash = '#/edit/' + s.id; };
          document.getElementById('tg').onclick = function () { api('/api/admin/sessions/' + s.id + '/status', 'POST', { status: s.status === 'open' ? 'closed' : 'open' }).then(draw); };
          document.getElementById('del').onclick = function () { if (confirm('Supprimer définitivement cette session et ses ' + st.count + ' évaluations ?')) api('/api/admin/sessions/' + s.id, 'DELETE').then(function () { location.hash = '#/'; }); };
          Array.prototype.forEach.call(document.querySelectorAll('[data-r]'), function (a) { a.onclick = function (e) { e.preventDefault(); if (confirm('Supprimer cette évaluation ?')) api('/api/admin/sessions/' + s.id + '/responses/' + a.getAttribute('data-r'), 'DELETE').then(draw); }; });
        }
      }).catch(function (e) { if (e.message !== 'auth') root.innerHTML = '<div class="main"><div class="empty">Session introuvable. <a href="#/">Retour</a></div></div>'; });
    };
    draw(); timer = setInterval(draw, 15000);
  }

  // ------------------------------------------------------------ formulaire session
  function form(id) {
    clearInterval(timer);
    if (!isAdmin()) { location.hash = '#/'; return; }
    var go = function (s) {
      s = s || {};
      var f = function (k, label, type, ph) { return '<div><label>' + label + '</label><input id="f_' + k + '" type="' + (type || 'text') + '" value="' + esc(s[k] == null ? '' : s[k]) + '" placeholder="' + esc(ph || '') + '"></div>'; };
      shell('new', '<p><a href="#/" class="link" style="text-decoration:none">← Retour</a></p><div class="panel"><h3>' + (id ? 'Modifier la session' : 'Nouvelle session de formation') + '</h3><div class="fl">' +
        f('title', 'Intitulé de la formation *', 'text', 'Ex. : Techniques d\'accueil client') + f('trainer', 'Formateur', 'text', 'Nom du formateur') +
        f('structure', 'Direction / Structure', 'text', 'Ex. : Direction régionale de Sfax') + f('location', 'Lieu', 'text', 'Ex. : Centre de formation, Tunis') +
        f('date_start', 'Date de début', 'date') + f('date_end', 'Date de fin', 'date') + f('expected', 'Nombre de participants prévus', 'number', 'Ex. : 25') + '</div>' +
        '<div id="e"></div><div class="acts" style="margin-top:18px"><button class="b y" id="sv">' + (id ? 'Enregistrer' : 'Créer la session et générer le QR code') + '</button><button class="b g" onclick="history.back()">Annuler</button></div></div>');
      document.getElementById('sv').onclick = function () {
        var b = {}; ['title', 'trainer', 'structure', 'location', 'date_start', 'date_end', 'expected'].forEach(function (k) { b[k] = document.getElementById('f_' + k).value; });
        if (id) b.status = s.status;
        api(id ? '/api/admin/sessions/' + id : '/api/admin/sessions', id ? 'PUT' : 'POST', b).then(function (r) { location.hash = '#/s/' + (id || r.id); toast(id ? 'Session enregistrée ✔' : 'Session créée ✔'); })
          .catch(function (e) { document.getElementById('e').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
      };
    };
    if (id) api('/api/admin/sessions/' + id).then(function (d) { go(d.session); }); else go();
  }

  // ------------------------------------------------------------ utilisateurs
  function users() {
    clearInterval(timer);
    if (!isAdmin()) { location.hash = '#/'; return; }
    api('/api/admin/users').then(function (list) {
      shell('users', '<h1>Utilisateurs</h1><p class="muted">Les <b>administrateurs</b> créent et gèrent les sessions. Les comptes de <b>consultation</b> (ex. directeurs régionaux) voient uniquement les résultats.</p>' +
        '<div class="panel"><div class="tbl"><table><thead><tr><th>Nom</th><th>Identifiant</th><th>Rôle</th><th></th></tr></thead><tbody>' + list.map(function (u) {
          return '<tr><td>' + esc(u.name) + '</td><td>' + esc(u.username) + '</td><td>' + (u.role === 'admin' ? 'Administrateur' : 'Consultation') + '</td><td style="text-align:right">' +
            '<button class="b g" data-pw="' + u.id + '">Mot de passe</button> ' + (u.id !== me.id ? '<button class="b r" data-del="' + u.id + '">Supprimer</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>' +
        '<div class="panel"><h3>Ajouter un utilisateur</h3><div class="fl"><div><label>Nom complet</label><input id="n_name"></div><div><label>Identifiant</label><input id="n_user"></div>' +
        '<div><label>Mot de passe (8 car. min.)</label><input id="n_pass" type="password"></div><div><label>Rôle</label><select id="n_role"><option value="viewer">Consultation</option><option value="admin">Administrateur</option></select></div></div>' +
        '<div id="e"></div><button class="b y" id="add" style="margin-top:14px">Ajouter</button></div>');
      document.getElementById('add').onclick = function () {
        api('/api/admin/users', 'POST', { name: v('n_name'), username: v('n_user'), password: v('n_pass'), role: v('n_role') }).then(function () { toast('Utilisateur ajouté ✔'); users(); })
          .catch(function (e) { document.getElementById('e').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
      };
      Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (b) { b.onclick = function () { if (confirm('Supprimer cet utilisateur ?')) api('/api/admin/users/' + b.getAttribute('data-del'), 'DELETE').then(users); }; });
      Array.prototype.forEach.call(document.querySelectorAll('[data-pw]'), function (b) { b.onclick = function () { var p = prompt('Nouveau mot de passe (8 caractères minimum) :'); if (p) api('/api/admin/users/' + b.getAttribute('data-pw') + '/password', 'POST', { password: p }).then(function () { toast('Mot de passe modifié ✔'); }).catch(function (e) { alert(e.message); }); }; });
    });
  }
  function v(id) { return document.getElementById(id).value; }

  // ------------------------------------------------------------ affiche imprimable
  function poster(id) {
    clearInterval(timer);
    api('/api/admin/sessions/' + id).then(function (d) {
      var s = d.session, dates = s.date_start ? fmtDate(s.date_start) + (s.date_end && s.date_end !== s.date_start ? ' → ' + fmtDate(s.date_end) : '') : '';
      root.innerHTML = '<div style="max-width:760px;margin:0 auto;padding:24px;text-align:center;font-family:system-ui,Arial,sans-serif">' +
        '<div class="noprint acts" style="justify-content:center;margin-bottom:14px"><button class="b y" onclick="window.print()">🖨️ Imprimer</button></div>' +
        '<div style="border:6px solid #0a4a9e;border-radius:28px;padding:30px;background:#fff">' +
        '<div style="background:#0a4a9e;color:#fff;border-radius:16px;padding:14px;border-bottom:6px solid #ffc928"><div style="font-size:30px;font-weight:800">Poste Tunisienne · البريد التونسي</div></div>' +
        '<div style="font-size:38px;font-weight:800;color:#072f6b;margin:26px 0 6px">Votre avis compte !</div><div style="font-size:26px;direction:rtl;color:#072f6b;margin-bottom:10px">رأيك يهمنا !</div>' +
        '<div style="font-size:22px;color:#16233a;font-weight:700">' + esc(s.title) + '</div><div style="color:#64728a;margin-top:4px">' + esc([s.location, dates].filter(Boolean).join(' · ')) + '</div>' +
        '<img src="/api/qr/' + s.code + '.svg" style="width:380px;max-width:80%;margin:18px auto 6px;display:block">' +
        '<div style="font-size:30px;font-weight:800;letter-spacing:.3em;color:#072f6b">' + s.code + '</div>' +
        '<div style="font-size:24px;margin:16px 0 4px;font-weight:700">📷 Scannez pour évaluer cette formation</div><div style="font-size:22px;direction:rtl">امسح الرمز لتقييم هذا التكوين</div>' +
        '<div style="font-size:44px;margin-top:16px;letter-spacing:.2em">😡 🙁 😐 🙂 😍</div></div></div>';
    });
  }

  // ------------------------------------------------------------ routage
  function route() {
    if (!me) return login();
    var go = function () {
      var h = location.hash || '#/', m;
      if ((m = /^#\/s\/(\d+)/.exec(h))) return detail(m[1]);
      if ((m = /^#\/edit\/(\d+)/.exec(h))) return form(m[1]);
      if ((m = /^#\/poster\/(\d+)/.exec(h))) return poster(m[1]);
      if (h === '#/new') return form();
      if (h === '#/users') return users();
      dashboard();
    };
    if (Q) go(); else fetch('/api/questions').then(function (r) { return r.json(); }).then(function (q) { Q = q; go(); });
  }
  window.addEventListener('hashchange', route);
  api('/api/me').then(function (u) { me = u; route(); }).catch(function () { login(); });
})();
