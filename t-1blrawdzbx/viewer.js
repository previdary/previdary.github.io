// Read-only viewer. Data = one sanitized snapshot.json written every ~45 s by scripts/publisher.py.
// Source order: (1) ?src=<url> ; (2) GitHub private-branch via a read-only token kept in this device's localStorage ; (3) ./snapshot.json (same origin).
const $ = (s, el = document) => el.querySelector(s);
const V = $('#view');
const CFG = { repo: 'previdary/solana-terminal', branch: 'viewer-data', path: 'snapshot.json' };
const S = { snap: null, view: '', charts: [], sort: { k: 'pnl_sol', d: -1 }, lastOk: 0, err: '', dex: {} };
const fmt = {
  sol: (x, d = 3) => x == null ? '–' : (+x).toFixed(d) + ' SOL',
  usd: x => x == null ? '–' : (Math.abs(x) >= 1e6 ? '$' + (x / 1e6).toFixed(2) + 'M' : Math.abs(x) >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'K' : '$' + (+x).toFixed(2)),
  pct: x => x == null ? '–' : (x > 0 ? '+' : '') + (+x).toFixed(2) + '%',
  cls: x => x > 0 ? 'g' : x < 0 ? 'r' : '',
  bkk: ms => ms ? new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour12: false }) : '–',
  age: ms => { if (!ms) return '–'; const s = (Date.now() - ms) / 1000; return s < 90 ? Math.round(s) + 's' : s < 5400 ? Math.round(s / 60) + 'm' : (s / 3600).toFixed(1) + 'h'; },
  dur: s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + 'h ' : '') + m + 'm'; },
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TS = ms => Math.floor(ms / 1000) + 7 * 3600;
const tok = () => localStorage.getItem('gh_ro_token') || '';

async function fetchSnap() {
  const qs = new URLSearchParams(location.search), src = qs.get('src');
  if (!src && !tok()) { const e = new Error('NEED_TOKEN'); e.code = 'NEED_TOKEN'; throw e; }
  let r;
  if (src) r = await fetch(src + (src.includes('?') ? '&' : '?') + '_=' + Date.now(), { cache: 'no-store' });
  else r = await fetch(`https://api.github.com/repos/${CFG.repo}/contents/${CFG.path}?ref=${CFG.branch}&_=${Date.now()}`, { headers: { Authorization: 'Bearer ' + tok(), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 || r.status === 404 ? 'HTTP ' + r.status + ' — check the access token in Setup' : 'HTTP ' + r.status);
  return r.json();
}
async function poll() {
  try { S.snap = await fetchSnap(); S.lastOk = Date.now(); S.err = ''; S.needToken = false; render(); }
  catch (e) {
    S.needToken = e.code === 'NEED_TOKEN' || e.message === 'NEED_TOKEN';
    S.err = S.needToken ? '' : String(e.message || e);
    render();
  }
}
setInterval(poll, 20000);

function renderChrome() {
  const s = S.snap, ageMs = s ? Date.now() - s.generated_ms : null;
  $('#sol').textContent = s && s.sol_usd ? '$' + (+s.sol_usd).toFixed(2) : '–';
  $('#book').textContent = s ? (s.book || '–') + ' · ' + (s.mode || '') : '–';
  $('#age').textContent = ageMs == null ? '–' : fmt.age(s.generated_ms);
  $('#age').className = ageMs == null ? '' : ageMs < 120e3 ? 'g' : ageMs < 600e3 ? 'y' : 'r';
  const b = $('#banner');
  if (S.err) b.innerHTML = `<div class="banner bad">Can't reach data: ${esc(S.err)}</div>`;
  else if (s && !s.engine_ok) b.innerHTML = '<div class="banner bad">Engine API unreachable at last snapshot</div>';
  else if (s && ageMs > 180e3) b.innerHTML = `<div class="banner">Snapshot is ${fmt.age(s.generated_ms)} old — the bot computer's publisher may be paused. Bots keep their own stops; this page is view-only.</div>`;
  else b.innerHTML = '';
  const hs = $('#healthstrip');
  if (s && s.health) hs.innerHTML = (s.health.streams || []).map(x => `<span class="dot ${!x.connected ? (x.critical ? 'bad' : 'warn') : 'ok'}"><i></i>${esc(x.name)}${x.connected ? ' ' + x.events_per_s + '/s' : ''}</span>`).join('');
}
setInterval(() => { $('#clock').textContent = fmt.bkk(Date.now()); if (S.snap) renderChrome(); }, 1000);

function killCharts() { S.charts.forEach(c => { try { c.remove(); } catch (e) { } }); S.charts = []; }
function mkChart(el, h = 240) {
  if (!window.LightweightCharts) { el.innerHTML = '<div class="empty">chart library unavailable</div>'; return null; }
  const c = LightweightCharts.createChart(el, { height: h, layout: { background: { color: 'transparent' }, textColor: '#8892a6' }, grid: { vertLines: { color: '#161c27' }, horzLines: { color: '#161c27' } }, rightPriceScale: { borderColor: '#1f2633' }, timeScale: { borderColor: '#1f2633', timeVisible: true }, localization: { timeFormatter: t => new Date(t * 1000).toISOString().slice(11, 16) + ' BKK' } });
  new ResizeObserver(() => el.isConnected && c.applyOptions({ width: el.clientWidth })).observe(el); S.charts.push(c); return c;
}
const dexLink = m => `https://dexscreener.com/solana/${m}`;
const coinCell = (sym, mint) => `<a href="#/coin/${esc(mint)}" style="color:#3b82f6">${esc(sym || mint.slice(0, 6))}</a>`;

function render() {
  renderChrome();
  const h = (location.hash || '#/bots').split('/'), v = h[1] || 'bots', arg = h.slice(2).join('/');
  const wantSetup = v === 'setup' || ((!S.snap) && (S.needToken || !tok()));
  document.querySelectorAll('[data-v]').forEach(a => a.classList.toggle('on', (wantSetup ? 'setup' : v) === a.dataset.v));
  if (wantSetup) {
    // Don't rebuild the form on poll — that would wipe a token the user is typing.
    if (S.view === 'setup' && $('#token')) { if ($('#ferr')) $('#ferr').textContent = S.err && !S.needToken ? S.err : ''; return; }
    return viewSetup();
  }
  if (!S.snap) {
    if (S.view === 'setup') return;
    S.view = '';
    V.innerHTML = `<div class="panel" id="cfg"><h3>Can't reach data</h3><div class="muted">${esc(S.err || 'Unknown error')}</div><p><a class="btn" id="opensetup" href="#/setup">Set up access</a></p></div>`;
    return;
  }
  const keepScroll = S.view === v && !arg ? scrollY : 0;
  killCharts(); S.view = v;
  ({ bots: viewBots, pos: viewPos, hot: viewHot, fills: viewFills, health: viewHealth, coin: viewCoin }[v] || viewBots)(S.snap, arg);
  if (keepScroll) scrollTo(0, keepScroll);
}
window.addEventListener('hashchange', () => { S.view = ''; render(); });

function viewBots(s) {
  const t = s.team || {};
  V.innerHTML = `<div class="grid g2"><div class="panel"><h3>Team P&L · ${esc(s.book)}</h3>
    <div class="big ${fmt.cls(t.pnl_sol)}">${fmt.sol(t.pnl_sol, 2)}</div>
    <div class="stats"><div class="stat"><div class="lbl">Equity</div><div class="mid">${fmt.sol(t.equity_sol, 2)}</div></div>
    <div class="stat"><div class="lbl">Realized</div><div class="mid ${fmt.cls(t.realized_sol)}">${fmt.sol(t.realized_sol, 2)}</div></div>
    <div class="stat"><div class="lbl">Unrealized</div><div class="mid ${fmt.cls(t.unrealized_sol)}">${fmt.sol(t.unrealized_sol, 2)}</div></div>
    <div class="stat"><div class="lbl">Open</div><div class="mid">${t.open_positions ?? '–'}</div></div>
    <div class="stat"><div class="lbl">Trades</div><div class="mid">${t.trades ?? '–'}</div></div></div></div>
    <div class="panel"><h3>Team equity (SOL)</h3><div id="eqc" class="chart" style="height:200px"></div></div></div>
    <div class="panel sect"><h3>Bots <select id="sortsel" style="float:right;background:#0b0e14;color:#e6e9ef;border:1px solid #2a3344;border-radius:6px;font-size:13px">${[['pnl_sol', 'P&L'], ['equity_sol', 'Equity'], ['open_positions', 'Open'], ['realized_sol', 'Realized'], ['trades', 'Trades'], ['id', 'Name']].map(([k, l]) => `<option value="${k}" ${S.sort.k === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select></h3><div class="tbl" id="bots"></div></div>`;
  const c = mkChart($('#eqc'), 200);
  if (c && s.equity_curve) c.addAreaSeries({ lineColor: '#3b82f6', topColor: 'rgba(59,130,246,.25)', bottomColor: 'rgba(59,130,246,0)', lineWidth: 2 }).setData(s.equity_curve.map(([ms, v]) => ({ time: TS(ms), value: v })));
  const draw = () => { const k = S.sort.k, d = k === 'id' ? 1 : -1; const rows = [...s.bots].sort((a, b) => k === 'id' ? a.id.localeCompare(b.id) : (b[k] ?? 0) - (a[k] ?? 0));
    $('#bots').innerHTML = `<table><tr><th>Bot</th><th class="hide-m">Strategy</th><th>Equity</th><th>P&L</th><th class="hide-m">Real.</th><th>Open</th><th class="hide-m">W/L</th><th class="hide-m">Last</th></tr>` +
      rows.map(b => `<tr><td>${esc(b.id.replace('SPT-', ''))}</td><td class="hide-m muted">${esc((b.strategy || '').split(' — ')[1] || '')}</td><td>${(+b.equity_sol).toFixed(2)}</td><td class="${fmt.cls(b.pnl_sol)}">${fmt.pct(b.pnl_pct)}</td><td class="hide-m ${fmt.cls(b.realized_sol)}">${(+b.realized_sol).toFixed(2)}</td><td>${b.open_positions || 0}</td><td class="hide-m">${b.wins}/${b.losses}</td><td class="hide-m muted">${esc(b.last_action || '')}</td></tr>`).join('') + '</table>'; };
  $('#sortsel').onchange = e => { S.sort.k = e.target.value; draw(); }; draw();
}

function posTable(ps) {
  if (!ps.length) return '<div class="empty">no open positions</div>';
  return `<table><tr><th>Bot</th><th>Coin</th><th>Unreal.</th><th>Value</th><th class="hide-m">Stop</th><th class="hide-m">High / Low</th><th class="hide-m">Rug@entry</th><th class="hide-m">Opened</th></tr>` +
    ps.map(p => `<tr><td>${esc(p.bot.replace('SPT-', ''))}</td><td>${coinCell(p.symbol, p.mint)}</td><td class="${fmt.cls(p.unrealized_pct)}">${fmt.pct(p.unrealized_pct)}</td><td>${(+p.value_sol).toFixed(3)}</td><td class="hide-m">${p.stop_pct ?? '–'}%</td><td class="hide-m">${fmt.pct(p.high_pct)} / ${fmt.pct(p.low_pct)}</td><td class="hide-m">${esc(p.rug_at_entry || '–')}</td><td class="hide-m muted">${fmt.age(p.entry_ms)} ago</td></tr>`).join('') + '</table>';
}
function viewPos(s) { V.innerHTML = `<div class="panel"><h3>Open positions (${(s.positions || []).length})</h3><div class="tbl">${posTable(s.positions || [])}</div></div>`; }

const rugPill = r => r ? `<span class="pill ${(r.verdict || '').toLowerCase()}">${esc(r.verdict)} ${r.risk ?? ''}</span>` : '';
function viewHot(s) {
  V.innerHTML = `<div class="panel"><h3>Hot coins · tap for live chart</h3><div id="hot">` + (s.hot || []).map(c => `<a href="#/coin/${esc(c.mint)}" class="coinrow" style="display:flex"><div><b>${esc(c.symbol)}</b> <span class="muted">${esc(c.status)}</span><div class="muted" style="font-size:12px">${esc(c.why || '')}</div></div><div style="text-align:right">${fmt.usd(c.mcap_usd)} ${rugPill(c.rug)}<div class="${fmt.cls(c.chg_5m_pct)}">${fmt.pct(c.chg_5m_pct)} 5m</div></div></a>`).join('') + '</div></div>';
}
function viewCoin(s, mint) {
  const c = (s.hot || []).find(x => x.mint === mint), held = (s.positions || []).filter(p => p.mint === mint);
  V.innerHTML = `<div class="panel"><h3>${esc(c ? c.symbol : mint.slice(0, 8))} <a class="muted" href="#/hot" style="float:right">← back</a></h3><div id="dxs" class="muted">loading live price from DexScreener…</div><div class="ca">${esc(mint)}</div></div>
    <div class="panel sect"><h3>Bots holding</h3><div class="tbl">${posTable(held)}</div></div><div class="panel sect" id="dxc"></div>`;
  (async () => { try { const r = await (await fetch('https://api.dexscreener.com/latest/dex/tokens/' + mint)).json(); const p = (r.pairs || []).filter(x => x.chainId === 'solana').sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
    if (!p) { $('#dxs').textContent = 'No DEX pair yet (still on the bonding curve?)'; return; }
    $('#dxs').innerHTML = `<span class="mid">$${p.priceUsd}</span> · mcap ${fmt.usd(p.marketCap || p.fdv)} · liq ${fmt.usd(p.liquidity?.usd)} · 5m <span class="${fmt.cls(p.priceChange?.m5)}">${fmt.pct(p.priceChange?.m5)}</span> · 1h <span class="${fmt.cls(p.priceChange?.h1)}">${fmt.pct(p.priceChange?.h1)}</span>`;
    $('#dxc').innerHTML = `<iframe class="dex" loading="lazy" src="https://dexscreener.com/solana/${p.pairAddress}?embed=1&theme=dark&info=0&trades=0"></iframe>`; } catch (e) { $('#dxs').textContent = 'DexScreener unavailable'; } })();
}
function viewFills(s) {
  V.innerHTML = `<div class="panel"><h3>Recent fills &amp; signals</h3>` + (s.activity || []).map(a => `<div class="coinrow"><div style="min-width:0"><span class="pill">${esc((a.bot || '').replace('SPT-', ''))}</span> ${esc(a.text)}</div><div class="muted" style="white-space:nowrap">${fmt.bkk(a.t)}</div></div>`).join('') + '</div>';
}
function viewHealth(s) {
  const h = s.health || {}, f = s.fills_ms || {};
  V.innerHTML = `<div class="panel"><h3>Engine health (as of ${fmt.bkk(s.generated_ms)} BKK)</h3><div class="tiles">
    <div class="tile"><div class="lbl">Engine</div><div class="v ${s.engine_ok ? 'g' : 'r'}">${s.engine_ok ? 'OK' : 'DOWN'}</div></div>
    <div class="tile"><div class="lbl">Uptime</div><div class="v">${fmt.dur(h.uptime_s)}</div></div><div class="tile"><div class="lbl">Stable for</div><div class="v">${fmt.dur(h.stable_s)}</div></div>
    <div class="tile"><div class="lbl">Coins tracked</div><div class="v">${h.coins ?? '–'}</div></div><div class="tile"><div class="lbl">Fill p50 / p95</div><div class="v">${f.p50 ?? '–'} / ${f.p95 ?? '–'} ms</div></div>
    <div class="tile"><div class="lbl">Wallet lat p50</div><div class="v">${h.wallet_latency_ms ? h.wallet_latency_ms.p50 + ' ms' : '–'}</div></div></div>
    <div class="tbl" style="margin-top:10px"><table><tr><th>Stream</th><th>State</th><th>ev/s</th><th>Last msg</th><th>Reconnects</th></tr>${(h.streams || []).map(x => `<tr><td>${esc(x.name)}</td><td class="${x.connected ? 'g' : 'r'}">${x.connected ? 'up' : 'DOWN'}</td><td>${x.events_per_s}</td><td>${x.last_msg_age_s}s</td><td>${x.reconnects}</td></tr>`).join('')}</table></div></div>`;
}
function viewSetup() {
  killCharts(); S.view = 'setup';
  const first = !tok();
  V.innerHTML = `<div class="panel" id="cfg">
    <h3>Data access</h3>
    <p class="muted" id="setupcopy">${first ? 'Paste your read-only token to start.' : 'This page is view-only. It reads a snapshot of the bots that the bot computer publishes every ~45 s. A <b>read-only</b> GitHub token (Contents: read, on solana-terminal only) stays on this device.'}</p>
    <div id="ferr" class="muted" style="color:#ef4444;min-height:1em">${esc(!first && S.err ? S.err : '')}</div>
    <form id="setupform" action="#">
      <input id="token" name="token" type="password" inputmode="text" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="github_pat_…" value="${esc(tok())}">
      <button type="submit" id="save">Save</button>
      <button type="button" id="clear" class="btn" style="background:#2a3344">Remove</button>
    </form>
    <div id="msg" class="muted" style="margin-top:8px"></div>
  </div>`;
  const save = async (ev) => {
    if (ev) ev.preventDefault();
    const val = ($('#token').value || '').trim();
    if (!val) { $('#msg').textContent = 'Paste a token first.'; return; }
    localStorage.setItem('gh_ro_token', val);
    $('#msg').textContent = 'Saved — fetching data…';
    try { S.snap = await fetchSnap(); S.err = ''; S.needToken = false; $('#msg').textContent = 'Connected ✓'; location.hash = '#/bots'; render(); }
    catch (e) { $('#msg').textContent = 'Failed: ' + (e.message === 'NEED_TOKEN' ? 'token missing' : e.message); }
  };
  $('#setupform').addEventListener('submit', save);
  $('#save').addEventListener('click', save);
  $('#clear').addEventListener('click', (ev) => { ev.preventDefault(); localStorage.removeItem('gh_ro_token'); $('#token').value = ''; S.snap = null; S.needToken = true; S.err = ''; $('#msg').textContent = 'Removed'; renderChrome(); });
}
poll();
