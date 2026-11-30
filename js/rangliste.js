// Online-Rangliste: lädt die öffentliche JSON vom Rising-Spin-Server (docs/server.md).
// Reiter: Einzel | Doppel | Vereine | Vereinsliga. Alles außer `players` ist optional; fehlt es, zeigt der Reiter „kommt bald“.
// Erwartetes Format (abgestimmt mit der Vereins-Session, 29.11.2026):
//   players / doubles.players: {} | {id: p} | [p], p = {rank,name,rrp,league,games,wins,losses,provisional,club:{tag,name}}
//   clubs: [{rank,tag,name,members,max_members,region,labels:[id],open,league,team_type,founded,crest:{shape,c1,c2,symbol},badges:[id]}]
//   club_leagues: [{id,name}]   club_tables: {"4er":[{league,group,week,teams:[{pos,tag,club,team_no,pts_w,pts_l,games_w,games_l,trend}]}],"2er":[…]}
// Test ohne Server-Daten: ?demo=1 (erfundene Daten für alle Reiter). Reiter per Anker verlinkbar: #doppel, #vereine, #vereinsliga.
(() => {
  const URL_JSON = "https://vps-01b89b67.vps.ovh.net/rangliste.json";
  const TOP = 100;
  const box = document.querySelector("[data-ranking]");
  if (!box) return;
  const en = document.documentElement.lang === "en";
  const T = en ? {
    tabs: { einzel: "Singles", doppel: "Doubles", vereine: "Clubs", vereinsliga: "Club league" },
    all: "All", season: "Season", updated: "Updated", rank: "Rank", player: "Player", pair: "Player",
    games: "Games", record: "W–L", prov: "provisional", provHint: "Fewer than 10 ranked games: rating still settling.",
    loading: "Loading leaderboard …", error: "The leaderboard can't be reached right now. Please try again later.", retry: "Try again",
    emptyTitle: "Season {s} starts soon", emptyText: "No one has played a ranked online match yet. The first players will appear here.",
    doubleTitle: "Online doubles coming soon", doubleText: "Search for a partner or bring a friend or clubmate, then play 2 against 2. Doubles get their own rating and leaderboard.",
    clubTitle: "Clubs coming soon", clubText: "Found your own club with friends or join one: name, short tag, crest, labels. Up to 30 members, everyone in one club.",
    leagueTitle: "The club league starts soon", leagueText: "Clubs enter teams of 4 or 2. Each week, groups of four play every Tuesday, Thursday and Sunday at 8 pm (German time). Sunday night: first place goes up, last place goes down. If someone is missing, a clubmate steps in.",
    filterEmpty: "No one in this league yet.", shown: "Top {n} of {t}", filter: "Filter by league", demo: "Demo data (not real)",
    search: "Search club name or tag", noClub: "No club found.", members: "members", open: "open to all", ask: "on request", founded: "founded",
    team4: "Teams of 4", team2: "Teams of 2", group: "Group", week: "Week", pts: "Points", gms: "Matches", team: "Team",
    up: "promotion", down: "relegation", lineup4: "2 doubles + 8 singles", lineup2: "1 doubles + 4 singles",
    schedule: "Tue · Thu · Sun 8 pm", teamNo: (n) => `${n}${["st", "nd", "rd"][n - 1] || "th"} team`,
  } : {
    tabs: { einzel: "Einzel", doppel: "Doppel", vereine: "Vereine", vereinsliga: "Vereinsliga" },
    all: "Alle", season: "Saison", updated: "Stand", rank: "Platz", player: "Spieler", pair: "Spieler",
    games: "Spiele", record: "S–N", prov: "vorläufig", provHint: "Weniger als 10 Ranglistenspiele: Wertung pendelt sich noch ein.",
    loading: "Rangliste wird geladen …", error: "Die Rangliste ist gerade nicht erreichbar. Bitte später noch einmal versuchen.", retry: "Nochmal laden",
    emptyTitle: "Saison {s} startet bald", emptyText: "Noch hat niemand ein Online-Ranglistenspiel gemacht. Die ersten Spieler erscheinen hier.",
    doubleTitle: "Online-Doppel kommt bald", doubleText: "Partner suchen lassen oder Freund bzw. Vereinskameraden mitbringen, dann 2 gegen 2. Doppel bekommt eine eigene Wertung und Rangliste.",
    clubTitle: "Vereine kommen bald", clubText: "Gründe mit Freunden deinen eigenen Verein oder tritt einem bei: Name, Kürzel, Wappen, Labels. Bis zu 30 Mitglieder, jeder in einem Verein.",
    leagueTitle: "Die Vereinsliga startet bald", leagueText: "Vereine melden 4er- oder 2er-Mannschaften. Jede Woche spielen Staffeln zu viert, Di, Do und So um 20 Uhr. Sonntagnacht steigt der Erste auf, der Letzte ab. Fehlt einer, springt ein Vereinskamerad ein.",
    filterEmpty: "In dieser Liga ist noch niemand.", shown: "Top {n} von {t}", filter: "Nach Liga filtern", demo: "Demo-Daten (nicht echt)",
    search: "Verein oder Kürzel suchen", noClub: "Kein Verein gefunden.", members: "Mitglieder", open: "offen", ask: "auf Anfrage", founded: "gegr.",
    team4: "4er-Mannschaften", team2: "2er-Mannschaften", group: "Staffel", week: "Woche", pts: "Punkte", gms: "Spiele", team: "Mannschaft",
    up: "Aufstieg", down: "Abstieg", lineup4: "2 Doppel + 8 Einzel", lineup2: "1 Doppel + 4 Einzel",
    schedule: "Di · Do · So 20 Uhr", teamNo: (n) => `${n}. Mannschaft`,
  };
  const LABELS = en ? {
    anfaenger: "Beginners welcome", ehrgeizig: "Ambitious", feierabend: "After-work", jeden_abend: "Every evening", wochenende: "Weekends only",
    familie: "Family club", senioren: "Senior power", jugend: "Youth", spass: "Fun first", aufstieg: "Going up", doppel: "Doubles fans", englisch: "English", deutsch: "German",
  } : {
    anfaenger: "Anfänger willkommen", ehrgeizig: "Ehrgeizig", feierabend: "Feierabendrunde", jeden_abend: "Jeden Abend da", wochenende: "Nur am Wochenende",
    familie: "Familienverein", senioren: "Senioren-Power", jugend: "Jugend", spass: "Spaß zuerst", aufstieg: "Aufstieg geplant", doppel: "Doppel-Fans", englisch: "Englisch", deutsch: "Deutsch",
  };
  const BADGES = en ? { aufstieg: ["⬆️", "Promoted"], meister: ["🏆", "Group winner"], bundesliga: ["⭐", "Reached Bundesliga"] }
    : { aufstieg: ["⬆️", "Aufgestiegen"], meister: ["🏆", "Staffelsieger"], bundesliga: ["⭐", "Bundesliga erreicht"] };
  const REGIONS = en ? { eu: "Europe", am: "Americas", na: "Americas", as: "Asia" } : { eu: "Europa", am: "Amerika", na: "Amerika", as: "Asien" };
  // Fallbacks, falls der Server die Leitern nicht mitschickt (Stand 28./29.11.2026).
  const LEAGUES = [
    { id: "kreisliga", min: 0, name: "Kreisliga" }, { id: "bezirksliga", min: 1050, name: "Bezirksliga" },
    { id: "landesliga", min: 1150, name: "Landesliga" }, { id: "oberliga", min: 1250, name: "Oberliga" },
    { id: "regionalliga", min: 1350, name: "Regionalliga" }, { id: "bundesliga", min: 1450, name: "Bundesliga" },
  ];
  const CLUB_LEAGUES = [{ id: "kreisklasse", name: "Kreisklasse" }, ...LEAGUES.map(({ id, name }) => ({ id, name }))];
  const TABS = ["einzel", "doppel", "vereine", "vereinsliga"];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
  const color = (c, fb) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : fb);
  const list = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
  const fromHash = () => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "einzel");
  let state = {
    tab: fromHash(), filter: { einzel: "all", doppel: "all", vereine: "all" }, query: "", teamType: "4er", demo: false,
    leagues: LEAGUES, clubLeagues: CLUB_LEAGUES, players: [], doubles: null, clubs: null, tables: null, season: 1, updated: 0,
  };

  function findLeague(id, leagues) {
    const key = slug(id);
    return leagues.find((l) => slug(l.id) === key || slug(l.name) === key);
  }
  function leagueOf(p, leagues) {
    return findLeague(p.league, leagues)
      || [...leagues].sort((a, b) => num(b.min) - num(a.min)).find((l) => num(p.rrp) >= num(l.min)) || leagues[0];
  }
  function players(raw, leagues) {
    const out = list(raw).filter((p) => p && typeof p === "object").map((p) => ({
      rank: num(p.rank), name: String(p.name || "?").slice(0, 40), rrp: Math.round(num(p.rrp)),
      games: num(p.games), wins: num(p.wins), losses: num(p.losses), provisional: !!p.provisional,
      league: leagueOf(p, leagues), club: p.club && p.club.tag ? { tag: String(p.club.tag).slice(0, 5), name: String(p.club.name || "") } : null,
    }));
    out.sort((a, b) => (a.rank && b.rank ? a.rank - b.rank : b.rrp - a.rrp));
    out.forEach((p, i) => { if (!p.rank) p.rank = i + 1; });
    return out;
  }
  function normalize(d) {
    const leagues = list(d.leagues).length ? list(d.leagues) : LEAGUES;
    const clubLeagues = list(d.club_leagues).length ? list(d.club_leagues) : CLUB_LEAGUES;
    const clubs = d.clubs ? list(d.clubs).filter((c) => c && c.name).map((c, i) => ({
      rank: num(c.rank) || i + 1, tag: String(c.tag || "").slice(0, 5), name: String(c.name).slice(0, 48),
      members: num(c.members), max: num(c.max_members) || 30, region: String(c.region || ""), open: c.open !== false,
      labels: list(c.labels).slice(0, 3), league: findLeague(c.league, clubLeagues) || (c.league_name ? { id: c.league, name: c.league_name } : null), type: c.team_type === "2er" ? "2er" : "4er",
      founded: num(c.founded), crest: c.crest || {}, badges: list(c.badges),
    })).sort((a, b) => a.rank - b.rank) : null;
    const tables = d.club_tables && typeof d.club_tables === "object" ? d.club_tables : null;
    return {
      leagues, clubLeagues, clubs, tables, season: num(d.season) || 1, updated: num(d.updated),
      players: players(d.players, leagues), doubles: d.doubles ? players(d.doubles.players ?? d.doubles, leagues) : null,
    };
  }

  // --- Bausteine ------------------------------------------------------------------
  function badge(l, leagues = state.leagues) {
    if (!l) return "";
    const tier = Math.max(0, leagues.findIndex((x) => x.id === l.id)) + (leagues === state.clubLeagues ? 0 : 1);
    const hint = l.min ? ` (${en ? "from" : "ab"} ${l.min} RRP)` : "";
    return `<span class="lg lg--${Math.min(tier, 6)}" title="${esc(l.name)}${hint}"><span>${esc(l.name)}</span></span>`;
  }
  const tag = (t, title) => (t ? `<span class="rk-tag" title="${esc(title || "")}">[${esc(t)}]</span>` : "");
  // Wappen wie im Spiel (scripts/verein_wappen.gd): Form in c1, Schrägband unten in c2, Symbol hell/dunkel je nach c1.
  const pt = (xy, r = 48, dy = 0) => xy.map(([x, y]) => `${(x * r).toFixed(1)},${(y * r + dy).toFixed(1)}`).join(" ");
  const ring = (n, rr, rot) => Array.from({ length: n }, (_, i) => [Math.cos(rot + (Math.PI * 2 * i) / n) * rr, Math.sin(rot + (Math.PI * 2 * i) / n) * rr]);
  const SHAPES = {
    schild: '<path d="M-40.8 -43.2H40.8V4.8C40.8 30 22 46 0 48C-22 46 -40.8 30 -40.8 4.8Z"/>',
    kreis: '<circle r="45.6"/>',
    raute: `<polygon points="${pt([[0, -1], [0.85, 0], [0, 1], [-0.85, 0]])}"/>`,
    sechseck: `<polygon points="${pt(ring(6, 0.95, -Math.PI / 2))}"/>`,
    wimpel: `<polygon points="${pt([[-0.8, -0.9], [0.8, -0.9], [0.8, 0.9], [0, 0.45], [-0.8, 0.9]])}"/>`,
  };
  const SHAPE_ALIAS = { rund: "kreis" };
  function symbol(y, col) {
    const P = (xy) => `<polygon points="${pt(xy, 48, -7.2)}" fill="${col}"/>`;
    const star = ring(10, 0.55, -Math.PI / 2).map(([x, yy], i) => (i % 2 ? [x * 0.45, yy * 0.45] : [x, yy]));
    const wave = Array.from({ length: 17 }, (_, i) => [-0.55 + 1.1 * (i / 16), Math.sin((i / 16) * Math.PI * 3) * 0.18]);
    const sym = {
      ball: `<circle cy="-7.2" r="20" fill="${col}"/>`,
      schlaeger: `<circle cy="-13" r="17.3" fill="${col}"/><path d="M0 2.4V22.6" stroke="${col}" stroke-width="9" stroke-linecap="round"/>`,
      stern: P(star),
      krone: P([[-0.5, 0.35], [-0.5, -0.3], [-0.25, 0], [0, -0.45], [0.25, 0], [0.5, -0.3], [0.5, 0.35]]),
      blitz: P([[0.12, -0.6], [-0.32, 0.08], [-0.02, 0.08], [-0.14, 0.6], [0.32, -0.1], [0.02, -0.1]]),
      netz: `<g stroke="${col}" fill="none" stroke-width="5.8"><rect x="-26.4" y="-16.8" width="52.8" height="19.2"/><path d="M-13.2 -16.8v19.2M0 -16.8v19.2M13.2 -16.8v19.2M-26.4 -7.2h52.8" stroke-width="3.5"/></g>`,
      herz: `<g fill="${col}"><circle cx="-9.6" cy="-13" r="11.5"/><circle cx="9.6" cy="-13" r="11.5"/></g>` + P([[-0.43, -0.04], [0.43, -0.04], [0, 0.5]]),
      flamme: P([[0, -0.6], [0.35, 0.05], [0.25, 0.45], [0, 0.55], [-0.25, 0.45], [-0.35, 0.05], [-0.08, -0.15]]),
      pfeil: P([[0, -0.6], [0.45, -0.05], [0.16, -0.05], [0.16, 0.55], [-0.16, 0.55], [-0.16, -0.05], [-0.45, -0.05]]),
      welle: `<polyline points="${pt(wave, 48, -7.2)}" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round"/>`,
    };
    return sym[y] || sym.ball;
  }
  function lum(hex) {
    let h = hex.slice(1);
    if (h.length === 3) h = h.replace(/./g, "$&$&");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  let crestId = 0;
  function crest(c, small = false) {
    const cr = c.crest && typeof c.crest === "object" ? c.crest : {};
    const shape = SHAPES[SHAPE_ALIAS[cr.shape] || cr.shape] || SHAPES.schild;
    const c1 = color(cr.c1, "#2a5bd7");
    let c2 = color(cr.c2, "#d63b3b");
    if (c1.toLowerCase() === c2.toLowerCase()) c2 = lum(c1) < 0.5 ? "#ffffff" : "#1a1a1a";
    const id = `cr${++crestId}`;
    return `<svg class="crest${small ? " crest--small" : ""}" viewBox="-52 -52 104 104" aria-hidden="true">`
      + `<defs><clipPath id="${id}">${shape}</clipPath></defs>`
      + `<g fill="${c1}">${shape}</g>`
      + `<polygon clip-path="url(#${id})" points="-57.6,7.2 57.6,-16.8 57.6,57.6 -57.6,57.6" fill="${c2}" fill-opacity=".9"/>`
      + `<g fill="none" stroke="#6B4226" stroke-width="5" stroke-linejoin="round">${shape}</g>`
      + symbol(cr.symbol, lum(c1) < 0.55 ? "#ffffff" : "#1a1a1f") + `</svg>`;
  }
  function soon(title, text, extra = "") {
    return `<div class="rk-empty panel"><div class="rk-empty__ball" aria-hidden="true"></div><span class="cs-stamp cs-stamp--small">Coming soon</span><h2>${esc(title)}</h2><p>${esc(text)}</p>${extra}</div>`;
  }
  function chips(kind, items, total) {
    const cur = state.filter[kind];
    return `<div class="rk-filter" role="group" aria-label="${T.filter}">`
      + [["all", T.all, total], ...items].map(([id, name, n]) => `<button type="button" class="rk-chip${id === cur ? " is-on" : ""}" data-f="${esc(id)}" data-k="${kind}" aria-pressed="${id === cur}">${esc(name)} <b>${n}</b></button>`).join("")
      + `</div>`;
  }

  // --- Reiter ---------------------------------------------------------------------
  function viewPlayers(kind, all) {
    const { leagues, season } = state;
    if (!all || !all.length) {
      const ladder = `<div class="rk-ladder">${leagues.map((l) => badge(l)).join("")}</div>`;
      return kind === "doppel" && !all ? soon(T.doubleTitle, T.doubleText, ladder)
        : soon(kind === "doppel" ? T.doubleTitle : T.emptyTitle.replace("{s}", season), kind === "doppel" ? T.doubleText : T.emptyText, ladder);
    }
    const f = state.filter[kind];
    const shown = f === "all" ? all : all.filter((p) => p.league.id === f);
    const rows = shown.slice(0, TOP);
    let html = chips(kind, leagues.map((l) => [l.id, l.name, all.filter((p) => p.league.id === l.id).length]), all.length);
    if (!rows.length) return `${html}<p class="rk-none">${T.filterEmpty}</p>`;
    html += `<p class="rk-count">${esc(T.shown.replace("{n}", rows.length).replace("{t}", shown.length))}</p><ol class="rk-list">`
      + `<li class="rk-row rk-row--head" aria-hidden="true"><span>${T.rank}</span><span>${T.player}</span><span>RRP</span><span>${T.games}</span><span>${T.record}</span></li>`
      + rows.map((p) => `<li class="rk-row${p.rank <= 3 ? ` rk-row--p${p.rank}` : ""}">`
        + `<span class="rk-rank">${p.rank}</span>`
        + `<span class="rk-name"><strong>${p.club ? tag(p.club.tag, p.club.name) + " " : ""}${esc(p.name)}</strong>${badge(p.league)}`
        + `${p.provisional ? `<span class="rk-prov" title="${T.provHint}">${T.prov}</span>` : ""}</span>`
        + `<span class="rk-rrp">${p.rrp}${p.provisional ? "<i>?</i>" : ""}</span>`
        + `<span class="rk-games">${p.games}</span>`
        + `<span class="rk-wl"><span class="w">${p.wins}</span>–<span class="l">${p.losses}</span></span></li>`).join("")
      + `</ol><p class="rk-legend"><span class="rk-prov">${T.prov}</span> ${T.provHint}</p>`;
    return html;
  }

  function viewClubs() {
    const { clubs, clubLeagues } = state;
    if (!clubs || !clubs.length) {
      const sample = `<div class="rk-labels">${Object.values(LABELS).slice(0, 6).map((l) => `<span>${esc(l)}</span>`).join("")}</div>`;
      return soon(T.clubTitle, T.clubText, sample);
    }
    const f = state.filter.vereine, q = state.query.trim().toLowerCase();
    const shown = clubs.filter((c) => (f === "all" || (c.league && c.league.id === f))
      && (!q || c.name.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q)));
    let html = `<label class="rk-search"><span class="sr-only">${T.search}</span><input type="search" data-q placeholder="${T.search}" value="${esc(state.query)}" autocomplete="off"></label>`
      + chips("vereine", clubLeagues.map((l) => [l.id, l.name, clubs.filter((c) => c.league && c.league.id === l.id).length]), clubs.length);
    if (!shown.length) return `${html}<p class="rk-none">${T.noClub}</p>`;
    html += `<p class="rk-count">${esc(T.shown.replace("{n}", Math.min(TOP, shown.length)).replace("{t}", shown.length))}</p><ol class="rk-clubs">`
      + shown.slice(0, TOP).map((c) => `<li class="club panel">`
        + `<span class="rk-rank">${c.rank}</span>${crest(c)}`
        + `<div class="club__body"><h3>${esc(c.name)} ${tag(c.tag)}</h3>`
        + `<p class="club__meta">${badge(c.league, clubLeagues)}<span>${c.members}/${c.max} ${T.members}</span>`
        + `${c.region ? `<span>${esc(REGIONS[c.region] || c.region)}</span>` : ""}<span>${c.type === "2er" ? T.team2 : T.team4}</span>`
        + `<span class="club__open${c.open ? "" : " is-ask"}">${c.open ? T.open : T.ask}</span>${c.founded ? `<span>${T.founded} ${c.founded}</span>` : ""}</p>`
        + `${c.labels.length ? `<div class="rk-labels">${c.labels.map((l) => `<span>${esc(LABELS[l] || l)}</span>`).join("")}</div>` : ""}</div>`
        + `${c.badges.length ? `<div class="club__badges">${c.badges.slice(0, 6).map((b) => `<span title="${esc((BADGES[b] || ["", b])[1])}">${(BADGES[b] || ["🏅"])[0]}</span>`).join("")}</div>` : ""}`
        + `</li>`).join("") + `</ol>`;
    return html;
  }

  function weekLabel(w) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(w || ""));
    if (m) return `<small>${en ? `Week of ${+m[3]} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m[2] - 1]}` : `Woche ab ${m[3]}.${m[2]}.`}</small>`;
    return num(w) > 0 ? `<small>${T.week} ${num(w)}</small>` : "";
  }
  function viewLeague() {
    const { tables, clubLeagues } = state;
    const type = state.teamType;
    const filled = (t) => (tables ? list(tables[t]).filter((g) => g && list(g.teams).length) : []);
    const groups = filled(type);
    const switcher = `<div class="rk-filter" role="group">${[["4er", T.team4, T.lineup4], ["2er", T.team2, T.lineup2]]
      .map(([id, name, sub]) => `<button type="button" class="rk-chip${id === type ? " is-on" : ""}" data-t="${id}" aria-pressed="${id === type}">${esc(name)} <small>${esc(sub)}</small></button>`).join("")}</div>`;
    if (!filled("4er").length && !filled("2er").length) {
      const ladder = `<div class="rk-ladder">${clubLeagues.map((l) => badge(l, clubLeagues)).join("")}</div><p class="rk-when">${T.schedule}</p>`;
      return soon(T.leagueTitle, T.leagueText, ladder);
    }
    if (!groups.length) return `${switcher}<p class="rk-none">${T.filterEmpty}</p>`;
    const order = (g) => -clubLeagues.findIndex((l) => l.id === (findLeague(g.league, clubLeagues) || {}).id);
    const sorted = [...groups].sort((a, b) => order(a) - order(b) || num(a.group) - num(b.group));
    return `${switcher}<p class="rk-count">${T.schedule}</p><div class="rk-tables">` + sorted.map((g) => {
      const l = findLeague(g.league, clubLeagues) || (g.league_name ? { id: g.league, name: g.league_name } : null);
      const teams = list(g.teams).map((t, i) => ({ ...t, pos: num(t.pos) || i + 1 })).sort((a, b) => a.pos - b.pos);
      return `<section class="ltable panel"><h3>${badge(l, clubLeagues)} <span>${T.group} ${num(g.group) || 1}</span>${weekLabel(g.week)}</h3>`
        + `<table><thead><tr><th>#</th><th>${T.team}</th><th>${T.pts}</th><th>${T.gms}</th></tr></thead><tbody>`
        + teams.map((t) => {
          const tr = t.trend === "up" ? `<span class="tr tr--up" title="${T.up}">▲</span>` : t.trend === "down" ? `<span class="tr tr--down" title="${T.down}">▼</span>` : "";
          return `<tr class="${t.trend === "up" ? "is-up" : t.trend === "down" ? "is-down" : ""}"><td>${num(t.pos)} ${tr}</td>`
            + `<td><span class="ltable__team">${t.crest ? crest(t, true) : ""}<span>${tag(t.tag)} ${esc(String(t.club || "").slice(0, 48))} <small>${esc(T.teamNo(num(t.team_no) || 1))}</small></span></span></td>`
            + `<td><b>${num(t.pts_w)}:${num(t.pts_l)}</b></td><td>${num(t.games_w)}:${num(t.games_l)}</td></tr>`;
        }).join("") + `</tbody></table></section>`;
    }).join("") + `</div>`;
  }

  function render() {
    const when = state.updated ? new Date(state.updated).toLocaleString(en ? "en-GB" : "de-DE", { dateStyle: "medium", timeStyle: "short" }) : "";
    box.querySelector("[data-ranking-meta]").innerHTML = `<span class="rk-season">${T.season} ${state.season}</span>`
      + (when ? `<span>${T.updated}: ${esc(when)}</span>` : "") + (state.demo ? `<span class="rk-demo">${T.demo}</span>` : "");
    box.querySelector("[data-ranking-tabs]").innerHTML = TABS.map((t) => `<button type="button" role="tab" class="rk-tab${t === state.tab ? " is-on" : ""}" data-tab="${t}" aria-selected="${t === state.tab}">${T.tabs[t]}</button>`).join("");
    const body = box.querySelector("[data-ranking-body]");
    const views = { einzel: () => viewPlayers("einzel", state.players), doppel: () => viewPlayers("doppel", state.doubles), vereine: viewClubs, vereinsliga: viewLeague };
    body.innerHTML = views[state.tab]();
  }

  function demoData() {
    const names = ["Mia K.", "TopspinTom", "Jule", "Kaiser42", "Netzroller", "Lena B.", "Schnittmeister", "Ole", "Pingo", "Ballkönigin", "Ritter", "Smashi"];
    const clubs = [
      { tag: "KLK", name: "TTC Kellerkinder Hintertupfingen", league: "bezirksliga", crest: { shape: "schild", c1: "#4FA6BF", c2: "#FFF4DE", symbol: "stern" }, labels: ["anfaenger", "feierabend"], badges: ["aufstieg", "meister"] },
      { tag: "NRS", name: "SV Netzroller 08", league: "kreisliga", crest: { shape: "kreis", c1: "#F0715A", c2: "#3B2616", symbol: "blitz" }, labels: ["ehrgeizig"], badges: {}, open: false },
      { tag: "PST", name: "Post SV Wasserturm", league: "bezirksliga", crest: { shape: "sechseck", c1: "#f2b705", c2: "#6B4226", symbol: "krone" }, labels: ["familie", "spass", "deutsch"], badges: ["bundesliga"], team_type: "2er" },
      { tag: "TSV", name: "TSV Blau-Weiß Dorf", league: "kreisklasse", crest: { shape: "wimpel", c1: "#2a5bd7", c2: "#f5f5f0", symbol: "schlaeger" }, labels: ["jugend", "wochenende"], badges: [] },
    ].map((c, i) => ({ rank: i + 1, members: [18, 9, 26, 4][i], max_members: 30, region: "eu", founded: 2026, ...c }));
    const player = (name, i) => {
      const games = i === 9 ? 4 : 40 - i * 3, wins = Math.round(games * (0.8 - i * 0.04)), c = clubs[i % 5];
      return { name, rrp: 1520 - i * 48, games, wins, losses: games - wins, provisional: games < 10, club: c ? { tag: c.tag, name: c.name } : null };
    };
    const t = (tag, club, team_no, w, l, gw, gl, trend) => ({ tag, club, team_no, pts_w: w, pts_l: l, games_w: gw, games_l: gl, trend });
    return {
      leagues: LEAGUES, season: 1, updated: Date.now(), players: names.map(player), doubles: { players: names.slice(0, 6).map(player) }, clubs,
      club_tables: {
        "4er": [
          { league: "bezirksliga", group: 1, week: 2, teams: [t("KLK", "TTC Kellerkinder", 1, 4, 0, 14, 6, "up"), t("PST", "Post SV Wasserturm", 1, 2, 2, 10, 10, ""), t("NRS", "SV Netzroller 08", 1, 1, 3, 9, 11, ""), t("TSV", "TSV Blau-Weiß Dorf", 1, 1, 3, 7, 13, "down")] },
          { league: "kreisklasse", group: 1, week: 2, teams: [t("KLK", "TTC Kellerkinder", 2, 3, 1, 12, 8, "up"), t("TSV", "TSV Blau-Weiß Dorf", 2, 3, 1, 11, 9, ""), t("NRS", "SV Netzroller 08", 2, 2, 2, 10, 10, ""), t("PST", "Post SV Wasserturm", 2, 0, 4, 7, 13, "down")] },
        ],
        "2er": [{ league: "kreisliga", group: 1, week: 2, teams: [t("PST", "Post SV Wasserturm", 1, 4, 0, 8, 2, "up"), t("KLK", "TTC Kellerkinder", 3, 2, 2, 5, 5, ""), t("TSV", "TSV Blau-Weiß Dorf", 3, 2, 2, 5, 5, ""), t("NRS", "SV Netzroller 08", 3, 0, 4, 2, 8, "down")] }],
      },
    };
  }

  async function load() {
    const body = box.querySelector("[data-ranking-body]");
    body.innerHTML = `<p class="rk-none">${T.loading}</p>`;
    try {
      let data;
      if (new URLSearchParams(location.search).has("demo")) { data = demoData(); state.demo = true; } else {
        const res = await fetch(URL_JSON, { cache: "no-cache" });
        if (!res.ok) throw new Error(res.status);
        data = await res.json();
      }
      state = { ...state, ...normalize(data) };
      render();
    } catch (e) {
      box.querySelector("[data-ranking-tabs]").innerHTML = "";
      body.innerHTML = `<div class="rk-empty panel"><p>${T.error}</p><button type="button" class="btn btn--small" data-retry>${T.retry}</button></div>`;
      body.querySelector("[data-retry]").addEventListener("click", load);
    }
  }

  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab],[data-f],[data-t]");
    if (!b) return;
    if (b.dataset.tab) { state.tab = b.dataset.tab; history.replaceState(null, "", b.dataset.tab === "einzel" ? location.pathname + location.search : `#${b.dataset.tab}`); }
    if (b.dataset.f) state.filter[b.dataset.k] = b.dataset.f;
    if (b.dataset.t) state.teamType = b.dataset.t;
    render();
    if (b.dataset.tab) box.querySelector(`[data-tab="${b.dataset.tab}"]`).focus();
  });
  box.addEventListener("input", (e) => {
    if (!e.target.matches("[data-q]")) return;
    state.query = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const inp = box.querySelector("[data-q]");
    inp.focus();
    inp.setSelectionRange(pos, pos);
  });
  window.addEventListener("hashchange", () => { state.tab = fromHash(); render(); });
  load();
})();
