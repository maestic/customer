// 마에스틱 쇼츠 운영 포털 - 프론트엔드 SPA (vanilla JS)
const $ = (sel, el = document) => el.querySelector(sel);
const app = $('#app');

// ───────── API ─────────
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `오류 (${res.status})`);
  return data;
}

function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  setTimeout(() => (t.className = 'toast'), 2600);
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 상태 → pill 색상
function statusPill(v) {
  const s = String(v ?? '').trim();
  if (!s || s === '-') return `<span class="pill gray">-</span>`;
  if (/완|approved|Y$/.test(s) || s === 'Y') return `<span class="pill green">${esc(s)}</span>`;
  if (/검수|review|revision|회신중|대본/.test(s)) return `<span class="pill yellow">${esc(s)}</span>`;
  if (/미진행|홀딩|미업로드|대기/.test(s)) return `<span class="pill red">${esc(s)}</span>`;
  return `<span class="pill blue">${esc(s)}</span>`;
}

const state = { me: null, view: null, ctx: {} };

// ───────── 진입 ─────────
async function boot() {
  try {
    state.me = await api('/api/me');
    renderShell();
  } catch {
    renderLogin();
  }
}

// ───────── 로그인 ─────────
function renderLogin() {
  let tab = 'customer';
  app.innerHTML = `
    <div class="login-wrap"><div class="login-card">
      <div class="logo">MAE<span>STIC</span></div>
      <div class="sub">유튜브 쇼츠 운영 관리 포털</div>
      <div class="tabs-login">
        <button data-t="customer" class="active">고객 로그인</button>
        <button data-t="admin">관리자</button>
      </div>
      <form id="loginForm">
        <div id="fields"></div>
        <button class="btn" style="width:100%;margin-top:18px" type="submit">로그인</button>
      </form>
      <div class="hint" id="hint"></div>
    </div></div>`;

  const fields = $('#fields'), hint = $('#hint');
  function renderFields() {
    if (tab === 'customer') {
      fields.innerHTML = `
        <label>고객번호</label><input id="cid" placeholder="예: 012" autocomplete="off" />
        <label>PIN (4자리)</label><input id="pin" type="password" inputmode="numeric" maxlength="4" placeholder="••••" />`;
      hint.innerHTML = '데모 고객 — 뉴스덕 <b>012 / 1012</b> · 부산광역시 <b>022 / 1022</b> · 엘사국제학교 <b>017 / 1017</b>';
    } else {
      fields.innerHTML = `
        <label>아이디</label><input id="uid" placeholder="admin" autocomplete="off" />
        <label>비밀번호</label><input id="upw" type="password" placeholder="••••••" />`;
      hint.innerHTML = '데모 관리자 — <b>admin / maestic2026</b>';
    }
  }
  renderFields();
  app.querySelectorAll('.tabs-login button').forEach((b) =>
    b.onclick = () => {
      tab = b.dataset.t;
      app.querySelectorAll('.tabs-login button').forEach((x) => x.classList.toggle('active', x === b));
      renderFields();
    });

  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      if (tab === 'customer') {
        await api('/api/login/customer', { method: 'POST', body: { customer_id: $('#cid').value.trim(), pin: $('#pin').value.trim() } });
      } else {
        await api('/api/login/admin', { method: 'POST', body: { username: $('#uid').value.trim(), password: $('#upw').value } });
      }
      state.me = await api('/api/me');
      renderShell();
      toast('로그인되었습니다.');
    } catch (err) { toast(err.message, true); }
  };
}

// ───────── 셸 ─────────
const NAV_ADMIN = [
  ['dashboard', '📊 대시보드'], ['uploads', '🗓 업로드 현황'], ['picks', '📰 기사 Pick'],
  ['scripts', '📝 대본 관리'], ['prompts', '🤖 AI 프롬프트'], ['customers', '👥 고객 관리'],
];
const NAV_CUST = [
  ['dashboard', '📊 내 현황'], ['uploads', '🗓 업로드 현황'], ['picks', '📰 기사 Pick'],
  ['scripts', '📝 대본'], ['prompts', '🤖 AI 대본생성'],
];

function renderShell(view = 'dashboard') {
  state.view = view;
  const isAdmin = state.me.role === 'admin';
  const nav = isAdmin ? NAV_ADMIN : NAV_CUST;
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div>
          <div class="logo">MAE<span>STIC</span></div>
          <div class="sub" style="font-size:11px">쇼츠 운영 포털</div>
        </div>
        <nav class="side-nav">
          ${nav.map(([k, t]) => `<button data-v="${k}" class="${k === view ? 'active' : ''}">${t}</button>`).join('')}
        </nav>
        <div class="side-foot">
          <div>${isAdmin ? '관리자' : `${esc(state.me.name)} (${esc(state.me.id)})`}</div>
          <button class="btn ghost sm" id="logout" style="margin-top:8px;width:100%">로그아웃</button>
        </div>
      </aside>
      <main class="main" id="main"></main>
    </div>`;

  app.querySelectorAll('.side-nav button').forEach((b) => b.onclick = () => renderShell(b.dataset.v));
  $('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); state.me = null; renderLogin(); };

  const views = { dashboard: viewDashboard, uploads: viewUploads, picks: viewPicks, scripts: viewScripts, prompts: viewPrompts, customers: viewCustomers };
  (views[view] || viewDashboard)($('#main'));
}

function topbar(title, right = '') {
  const role = state.me.role === 'admin' ? '관리자' : '고객';
  return `<div class="topbar"><div class="flex"><h1>${title}</h1><span class="badge role">${role}</span></div><div>${right}</div></div>`;
}

// ───────── 대시보드 ─────────
async function viewDashboard(main) {
  main.innerHTML = topbar('대시보드') + `<div id="dash">불러오는 중…</div>`;
  const isAdmin = state.me.role === 'admin';
  if (isAdmin) {
    const [customers, uploads] = await Promise.all([api('/api/customers'), api('/api/uploads?year=2026&month=3')]);
    const totalSubs = uploads.filter(u => u.week === 4).reduce((s, u) => s + (u.subscribers || 0), 0);
    const pending = uploads.filter(u => /미진행|검수|홀딩|대기/.test(u.scheduled || '')).length;
    $('#dash').innerHTML = `
      <div class="grid cols-4">
        <div class="stat"><div class="k">총 고객사</div><div class="v">${customers.length}</div></div>
        <div class="stat"><div class="k">활성 상품</div><div class="v">${new Set(customers.map(c=>c.product)).size}종</div></div>
        <div class="stat"><div class="k">3월 총 구독자(4주차)</div><div class="v mono">${totalSubs.toLocaleString()}</div></div>
        <div class="stat"><div class="k">진행대기/검수 건</div><div class="v">${pending}</div></div>
      </div>
      <div class="card" style="margin-top:18px"><h3>고객사 요약 (2026년 3월 4주차)</h3>
        <table><thead><tr><th>고객</th><th>상품</th><th>주간수량</th><th>제작누적</th><th>예약업로드</th><th>현재구독자</th><th>메모</th></tr></thead>
        <tbody>${customers.map(c => {
          const u = uploads.find(x => x.customer_id === c.id && x.week === 4) || {};
          return `<tr class="row-click" data-cid="${c.id}"><td><b>${esc(c.name)}</b><br><span class="muted">${c.id}</span></td>
            <td><span class="pill blue">${esc(c.product)}</span></td><td>${esc(u.weekly_qty||'-')}</td>
            <td>${statusPill(u.cumulative)}</td><td>${statusPill(u.scheduled)}</td>
            <td class="mono">${(u.subscribers||0).toLocaleString()}</td><td class="muted">${esc((u.memo||'').slice(0,30))}</td></tr>`;
        }).join('')}</tbody></table>
      </div>`;
    main.querySelectorAll('.row-click').forEach(r => r.onclick = () => { state.ctx.customer_id = r.dataset.cid; renderShell('uploads'); });
  } else {
    const [cust, uploads] = await Promise.all([api('/api/customers/' + state.me.id), api('/api/uploads')]);
    const w4 = uploads.find(u => u.week === 4) || {};
    $('#dash').innerHTML = `
      <div class="grid cols-4">
        <div class="stat"><div class="k">가입상품</div><div class="v" style="font-size:18px">${esc(cust.product)}</div></div>
        <div class="stat"><div class="k">월 제작수</div><div class="v">${cust.monthly_qty ?? '-'}</div></div>
        <div class="stat"><div class="k">계약회차(개월)</div><div class="v">${esc(cust.contract_rounds)}</div></div>
        <div class="stat"><div class="k">현재 구독자</div><div class="v mono">${(w4.subscribers||0).toLocaleString()}</div></div>
      </div>
      <div class="card" style="margin-top:18px"><h3>${esc(cust.name)} · 2026년 3월 주차별 진행</h3>
        ${uploadsTable(uploads, false)}
      </div>`;
  }
}

// ───────── 업로드 현황 ─────────
function uploadsTable(rows, admin) {
  if (!rows.length) return `<div class="empty">데이터가 없습니다.</div>`;
  return `<table><thead><tr><th>주차</th><th>주간수량</th><th>업로드주기</th><th>계약회차</th><th>제작</th><th>누적</th><th>예약업로드</th><th>구독자</th><th>메모</th><th></th></tr></thead>
    <tbody>${rows.map(u => `<tr>
      <td><b>${u.week}주</b></td><td>${esc(u.weekly_qty||'-')}</td><td>${esc(u.upload_cycle||'-')}</td>
      <td>${esc(u.contract_round||'-')}</td><td>${statusPill(u.produced)}</td><td>${statusPill(u.cumulative)}</td>
      <td>${statusPill(u.scheduled)}</td><td class="mono">${(u.subscribers||0).toLocaleString()}</td>
      <td class="muted" style="max-width:220px">${esc(u.memo||'')}</td>
      <td><button class="btn ghost sm" data-edit="${u.id}">수정</button></td></tr>`).join('')}</tbody></table>`;
}

async function viewUploads(main) {
  const isAdmin = state.me.role === 'admin';
  let cid = isAdmin ? (state.ctx.customer_id || '') : state.me.id;
  let customers = [];
  if (isAdmin) customers = await api('/api/customers');

  const selector = isAdmin ? `<select id="custSel" style="width:240px">
      <option value="">— 고객 선택 —</option>
      ${customers.map(c => `<option value="${c.id}" ${c.id===cid?'selected':''}>${esc(c.name)} (${c.id})</option>`).join('')}
    </select>` : '';

  main.innerHTML = topbar('업로드 현황', selector) + `<div class="muted" style="margin-bottom:12px">2026년 3월 · 주차별 제작/업로드 현황 (${isAdmin?'관리자: 전체 항목 수정 가능':'메모(고객요청)만 수정 가능'})</div><div id="ul"></div>`;

  async function load() {
    const box = $('#ul');
    if (isAdmin && !cid) { box.innerHTML = `<div class="empty">상단에서 고객을 선택하세요.</div>`; return; }
    box.innerHTML = '불러오는 중…';
    const rows = await api('/api/uploads?customer_id=' + cid + '&year=2026&month=3');
    box.innerHTML = `<div class="card">${uploadsTable(rows, isAdmin)}</div>`;
    box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editUpload(rows.find(r => r.id == b.dataset.edit), load));
  }
  if (isAdmin) $('#custSel').onchange = (e) => { cid = e.target.value; state.ctx.customer_id = cid; load(); };
  load();
}

function editUpload(row, done) {
  const isAdmin = state.me.role === 'admin';
  const F = (id, label, val, full) => `<div style="${full?'grid-column:1/-1':''}"><label>${label}</label><input id="${id}" value="${esc(val??'')}" ${isAdmin?'':'disabled'} /></div>`;
  openModal(`${row.week}주차 업로드 수정`, `
    <div class="grid cols-2">
      ${F('f_weekly_qty','주간제작수량',row.weekly_qty)}
      ${F('f_upload_cycle','업로드 주기',row.upload_cycle)}
      ${F('f_contract_round','계약회차',row.contract_round)}
      ${F('f_produced','제작갯수',row.produced)}
      ${F('f_cumulative','제작누적',row.cumulative)}
      ${F('f_scheduled','예약업로드',row.scheduled)}
      <div><label>현재구독자</label><input id="f_subscribers" type="number" value="${row.subscribers??''}" ${isAdmin?'':'disabled'} /></div>
    </div>
    <label>고객요청 및 메모 ${isAdmin?'':'<span class="muted">(고객 수정 가능)</span>'}</label>
    <textarea id="f_memo" rows="3">${esc(row.memo||'')}</textarea>`,
    async () => {
      const body = isAdmin ? {
        weekly_qty: $('#f_weekly_qty').value, upload_cycle: $('#f_upload_cycle').value, contract_round: $('#f_contract_round').value,
        produced: $('#f_produced').value, cumulative: $('#f_cumulative').value, scheduled: $('#f_scheduled').value,
        subscribers: Number($('#f_subscribers').value) || null, memo: $('#f_memo').value,
      } : { memo: $('#f_memo').value };
      await api('/api/uploads/' + row.id, { method: 'PUT', body });
      closeModal(); toast('저장되었습니다.'); done();
    });
}

// ───────── 기사 Pick ─────────
async function viewPicks(main) {
  const isAdmin = state.me.role === 'admin';
  let cid = isAdmin ? (state.ctx.customer_id || '') : state.me.id;
  let customers = isAdmin ? await api('/api/customers') : [];
  const right = isAdmin ? `<div class="flex">
      <select id="custSel" style="width:200px"><option value="">— 고객 선택 —</option>
      ${customers.map(c=>`<option value="${c.id}" ${c.id===cid?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
      <button class="btn sm" id="newSet">+ Pick 세트</button></div>` : '';
  main.innerHTML = topbar('기사 Pick', right) +
    `<div class="muted" style="margin-bottom:12px">관리자 추천 최대 10개 + 고객 직접입력 최대 5개 → 고객이 최대 5개 선택</div><div id="picks"></div>`;

  async function loadList() {
    const box = $('#picks');
    if (isAdmin && !cid) { box.innerHTML = `<div class="empty">고객을 선택하세요.</div>`; return; }
    const url = isAdmin ? '/api/picks?customer_id=' + cid : '/api/picks';
    const sets = await api(url);
    if (!sets.length) { box.innerHTML = `<div class="empty">생성된 Pick 세트가 없습니다.</div>`; return; }
    box.innerHTML = sets.map(s => `<div class="card row-click" data-set="${s.id}">
      <div class="flex between"><div><b>${esc(s.title)}</b> <span class="muted">· ${s.year}년 ${s.month}월 ${s.week}주차</span></div>
      <div class="flex">${statusPill(s.status==='selected'?'선택완료':'진행중')}
      <span class="badge">기사 ${s.article_count??''} · 선택 ${s.selected_count??0}</span></div></div></div>`).join('');
    box.querySelectorAll('[data-set]').forEach(c => c.onclick = () => openPickDetail(c.dataset.set, loadList));
  }
  if (isAdmin) {
    $('#custSel').onchange = e => { cid = e.target.value; state.ctx.customer_id = cid; loadList(); };
    $('#newSet').onclick = () => {
      if (!cid) return toast('먼저 고객을 선택하세요.', true);
      openModal('새 기사 Pick 세트', `
        <label>제목</label><input id="ps_title" value="기사 Pick" />
        <div class="grid cols-3"><div><label>연도</label><input id="ps_year" type="number" value="2026"/></div>
        <div><label>월</label><input id="ps_month" type="number" value="3"/></div>
        <div><label>주차</label><input id="ps_week" type="number" value="1"/></div></div>`,
        async () => {
          await api('/api/picks', { method:'POST', body:{ customer_id: cid, title: $('#ps_title').value, year:+$('#ps_year').value, month:+$('#ps_month').value, week:+$('#ps_week').value }});
          closeModal(); toast('세트 생성됨'); loadList();
        });
    };
  }
  loadList();
}

async function openPickDetail(setId, refresh) {
  const isAdmin = state.me.role === 'admin';
  const set = await api('/api/picks/' + setId);
  const adminArts = set.articles.filter(a => a.source === 'admin');
  const custArts = set.articles.filter(a => a.source === 'customer');
  const selected = new Set(set.articles.filter(a => a.selected).map(a => a.id));

  const renderArt = (a) => `<div class="article ${selected.has(a.id)?'sel':''}">
    <input type="checkbox" class="chk" data-pick="${a.id}" ${selected.has(a.id)?'checked':''} />
    <div style="flex:1">
      <div class="t">${esc(a.title)}</div>
      <div class="meta"><span class="src-${a.source}">${a.source==='admin'?'관리자 추천':'고객 입력'}</span>
        ${a.url?` · <a href="${esc(a.url)}" target="_blank">기사링크</a>`:''} ${a.summary?` · ${esc(a.summary)}`:''}</div>
    </div>
    ${(isAdmin || a.source==='customer') ? `<button class="x" data-del="${a.id}" title="삭제">×</button>`:''}
  </div>`;

  const body = `
    <div class="section-title">관리자 추천 (${adminArts.length}/10)</div>
    ${adminArts.map(renderArt).join('') || '<div class="muted" style="font-size:12px">추천 기사 없음</div>'}
    <div class="section-title">고객 직접 입력 (${custArts.length}/5)</div>
    ${custArts.map(renderArt).join('') || '<div class="muted" style="font-size:12px">입력 기사 없음</div>'}
    <div class="card" style="margin-top:14px;background:var(--panel2)">
      <h3>${isAdmin?'추천 기사 추가':'기사 직접 추가'}</h3>
      <input id="na_title" placeholder="기사 제목" />
      <div class="grid cols-2" style="margin-top:8px"><input id="na_url" placeholder="URL (선택)"/><input id="na_summary" placeholder="요약 (선택)"/></div>
      <button class="btn sm" id="addArt" style="margin-top:10px">추가</button>
    </div>
    <div class="muted" style="margin-top:8px;font-size:12px">선택된 기사: <b id="selCount">${selected.size}</b> / 5</div>`;

  openModal(`${esc(set.title)} · ${set.week}주차`, body, async () => {
    const ids = [...document.querySelectorAll('[data-pick]:checked')].map(c => +c.dataset.pick);
    if (ids.length > 5) return toast('최대 5개까지 선택 가능합니다.', true);
    await api('/api/picks/' + setId + '/select', { method: 'POST', body: { article_ids: ids } });
    closeModal(); toast('선택이 저장되었습니다.'); refresh();
  }, '선택 저장');

  // 체크박스 제한 + 카운트
  const updateCount = () => {
    const n = document.querySelectorAll('[data-pick]:checked').length;
    $('#selCount').textContent = n;
    document.querySelectorAll('[data-pick]').forEach(c => { if (!c.checked) c.disabled = n >= 5; });
    document.querySelectorAll('.article').forEach(el => {
      const cb = el.querySelector('[data-pick]'); el.classList.toggle('sel', cb && cb.checked);
    });
  };
  document.querySelectorAll('[data-pick]').forEach(c => c.onchange = updateCount);
  updateCount();
  $('#addArt').onclick = async () => {
    const title = $('#na_title').value.trim();
    if (!title) return toast('제목을 입력하세요.', true);
    try {
      await api('/api/picks/' + setId + '/articles', { method:'POST', body:{ title, url: $('#na_url').value.trim(), summary: $('#na_summary').value.trim() }});
      closeModal(); openPickDetail(setId, refresh);
    } catch (e) { toast(e.message, true); }
  };
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    try { await api('/api/articles/' + b.dataset.del, { method:'DELETE' }); closeModal(); openPickDetail(setId, refresh); }
    catch (e) { toast(e.message, true); }
  });
}

// ───────── 대본 관리 ─────────
const SCRIPT_STATUS = { uploaded:'업로드됨', review:'검토중', revision:'수정요청', approved:'승인완료' };
async function viewScripts(main) {
  const isAdmin = state.me.role === 'admin';
  let cid = isAdmin ? (state.ctx.customer_id || '') : state.me.id;
  let customers = isAdmin ? await api('/api/customers') : [];
  const right = `<div class="flex">
    ${isAdmin ? `<select id="custSel" style="width:200px"><option value="">— 전체 —</option>${customers.map(c=>`<option value="${c.id}" ${c.id===cid?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`:''}
    <button class="btn sm" id="newScript">+ 대본 업로드</button></div>`;
  main.innerHTML = topbar('대본 관리', right) + `<div id="scripts"></div>`;

  async function load() {
    const url = '/api/scripts' + (isAdmin && cid ? '?customer_id=' + cid : '');
    const rows = await api(url);
    $('#scripts').innerHTML = rows.length ? `<div class="card"><table>
      <thead><tr><th>제목</th>${isAdmin?'<th>고객</th>':''}<th>버전</th><th>상태</th><th>작성</th><th>수정일</th></tr></thead>
      <tbody>${rows.map(s=>`<tr class="row-click" data-s="${s.id}"><td><b>${esc(s.title)}</b></td>
        ${isAdmin?`<td>${esc(s.customer_name||s.customer_id)}</td>`:''}<td>v${s.version}</td>
        <td>${statusPill(SCRIPT_STATUS[s.status]||s.status)}</td><td><span class="badge">${s.author_type==='admin'?'관리자':'고객'}</span></td>
        <td class="muted">${esc((s.updated_at||'').slice(0,16))}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">대본이 없습니다. 우측 상단에서 업로드하세요.</div>`;
    $('#scripts').querySelectorAll('[data-s]').forEach(r => r.onclick = () => openScript(r.dataset.s, load));
  }
  if (isAdmin) $('#custSel').onchange = e => { cid = e.target.value; state.ctx.customer_id = cid; load(); };
  $('#newScript').onclick = () => {
    if (isAdmin && !cid) return toast('먼저 고객을 선택하세요.', true);
    openModal('대본 업로드', `<label>제목</label><input id="sc_title" placeholder="쇼츠 제목"/>
      <label>대본 내용</label><textarea id="sc_content" rows="10" placeholder="[훅]...\n[전개]...\n[마무리]..."></textarea>`,
      async () => {
        const body = { title: $('#sc_title').value.trim(), content: $('#sc_content').value.trim() };
        if (isAdmin) body.customer_id = cid;
        if (!body.title || !body.content) return toast('제목과 내용을 입력하세요.', true);
        await api('/api/scripts', { method:'POST', body }); closeModal(); toast('대본이 업로드되었습니다.'); load();
      });
  };
  load();
}

async function openScript(id, refresh) {
  const isAdmin = state.me.role === 'admin';
  const s = await api('/api/scripts/' + id);
  const reviews = s.reviews.map(r => `<div class="article"><div style="flex:1">
    <div class="meta"><b>${r.reviewer_type==='admin'?'관리자':'고객'}</b> · ${statusPill(r.decision==='approve'?'승인':r.decision==='revise'?'수정요청':'의견')} <span class="muted">${esc((r.created_at||'').slice(0,16))}</span></div>
    <div style="margin-top:4px">${esc(r.comment)}</div></div></div>`).join('') || '<div class="muted" style="font-size:12px">검토 의견 없음</div>';

  openModal(`${esc(s.title)} (v${s.version}) · ${SCRIPT_STATUS[s.status]||s.status}`, `
    <label>대본 내용 ${isAdmin?'':'<span class="muted">(읽기/수정)</span>'}</label>
    <textarea id="sc_content" rows="9">${esc(s.content)}</textarea>
    <div class="flex" style="margin-top:8px"><button class="btn secondary sm" id="saveContent">내용 저장(새 버전)</button></div>
    <div class="section-title">검토 의견</div>${reviews}
    <div class="card" style="background:var(--panel2);margin-top:10px"><h3>의견 추가</h3>
      <textarea id="rv_comment" rows="3" placeholder="검토 의견 / 수정 요청 사항"></textarea>
      <div class="flex" style="margin-top:10px">
        <select id="rv_decision" style="width:160px">
          <option value="comment">의견만</option><option value="revise">수정 요청</option><option value="approve">승인</option>
        </select>
        <button class="btn sm" id="addReview">의견 등록</button>
      </div></div>`, null, null);

  $('#saveContent').onclick = async () => {
    await api('/api/scripts/' + id, { method:'PUT', body:{ content: $('#sc_content').value }});
    closeModal(); toast('새 버전으로 저장되었습니다.'); refresh();
  };
  $('#addReview').onclick = async () => {
    const comment = $('#rv_comment').value.trim();
    if (!comment) return toast('의견을 입력하세요.', true);
    await api('/api/scripts/' + id + '/reviews', { method:'POST', body:{ comment, decision: $('#rv_decision').value }});
    closeModal(); toast('의견이 등록되었습니다.'); refresh();
  };
}

// ───────── AI 프롬프트 / 생성 ─────────
async function viewPrompts(main) {
  const isAdmin = state.me.role === 'admin';
  let cid = isAdmin ? (state.ctx.customer_id || '') : state.me.id;
  let customers = isAdmin ? await api('/api/customers') : [];
  const cfg = await api('/api/ai/config');
  const cfgBadge = `<span class="badge">GPT ${cfg.gpt.enabled?'🟢':'⚪(mock)'}</span> <span class="badge">Claude ${cfg.claude.enabled?'🟢':'⚪(mock)'}</span>`;
  const right = `<div class="flex">${cfgBadge}
    ${isAdmin?`<select id="custSel" style="width:180px"><option value="">— 고객 선택 —</option>${customers.map(c=>`<option value="${c.id}" ${c.id===cid?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
    <button class="btn sm" id="newPrompt">+ 프롬프트</button>`:''}</div>`;
  main.innerHTML = topbar('AI 프롬프트', right) +
    `<div class="muted" style="margin-bottom:12px">고객별 GPT/Claude 프롬프트를 관리하고, 변수(예: {{topic}})를 채워 대본 초안을 생성합니다.</div><div id="prompts"></div>`;

  async function load() {
    const box = $('#prompts');
    if (!cid) { box.innerHTML = `<div class="empty">고객을 선택하세요.</div>`; return; }
    const list = await api('/api/prompts?customer_id=' + cid);
    box.innerHTML = (list.length ? list.map(p => `<div class="card">
      <div class="flex between"><div><b>${esc(p.name)}</b> <span class="badge">${p.provider.toUpperCase()}${p.model?` · ${esc(p.model)}`:''}</span></div>
        <div class="flex">${isAdmin?`<button class="btn ghost sm" data-edit="${p.id}">수정</button><button class="btn ghost sm" data-del="${p.id}">삭제</button>`:''}
        <button class="btn sm" data-run="${p.id}">대본 생성 ▶</button></div></div>
      <div class="muted" style="margin-top:8px;font-size:12px"><b>System:</b> ${esc((p.system_prompt||'').slice(0,120))}</div>
      <div class="muted" style="font-size:12px"><b>Template:</b> ${esc((p.user_template||'').slice(0,120))}</div>
    </div>`).join('') : `<div class="empty">등록된 프롬프트가 없습니다.</div>`);
    box.querySelectorAll('[data-run]').forEach(b => b.onclick = () => runPrompt(list.find(p=>p.id==b.dataset.run)));
    box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editPrompt(cid, list.find(p=>p.id==b.dataset.edit), load));
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if(confirm('삭제할까요?')){ await api('/api/prompts/'+b.dataset.del,{method:'DELETE'}); load(); }});

    // 최근 생성 이력
    const runs = await api('/api/ai/runs?customer_id=' + cid);
    if (runs.length) box.innerHTML += `<div class="card"><h3>최근 AI 생성 이력</h3>${runs.slice(0,5).map(r=>`
      <div class="article"><div style="flex:1"><div class="meta"><span class="badge">${r.provider.toUpperCase()}</span> ${statusPill(r.status==='mock'?'MOCK':r.status==='done'?'완료':'오류')} <span class="muted">${esc((r.created_at||'').slice(0,16))}</span></div>
      <div class="ai-out" style="margin-top:6px;max-height:140px">${esc(r.output)}</div></div></div>`).join('')}</div>`;
  }
  if (isAdmin) {
    $('#custSel').onchange = e => { cid = e.target.value; state.ctx.customer_id = cid; load(); };
    $('#newPrompt').onclick = () => { if(!cid) return toast('고객을 먼저 선택하세요.',true); editPrompt(cid, null, load); };
  }
  load();
}

function editPrompt(cid, p, done) {
  openModal(p ? '프롬프트 수정' : '새 프롬프트', `
    <label>이름</label><input id="p_name" value="${esc(p?.name||'')}" placeholder="예: 뉴스 쇼츠 대본"/>
    <div class="grid cols-2">
      <div><label>제공자</label><select id="p_provider"><option value="gpt" ${p?.provider==='gpt'?'selected':''}>GPT (OpenAI)</option><option value="claude" ${p?.provider==='claude'?'selected':''}>Claude (Anthropic)</option></select></div>
      <div><label>모델</label><input id="p_model" value="${esc(p?.model||'')}" placeholder="gpt-4o-mini / claude-sonnet-4-6"/></div>
    </div>
    <label>System 프롬프트</label><textarea id="p_system" rows="4">${esc(p?.system_prompt||'')}</textarea>
    <label>User 템플릿 (변수: {{topic}} 등)</label><textarea id="p_template" rows="4">${esc(p?.user_template||'')}</textarea>`,
    async () => {
      const body = { customer_id: cid, name: $('#p_name').value.trim(), provider: $('#p_provider').value, model: $('#p_model').value.trim(),
        system_prompt: $('#p_system').value, user_template: $('#p_template').value };
      if (!body.name) return toast('이름을 입력하세요.', true);
      if (p) await api('/api/prompts/' + p.id, { method:'PUT', body });
      else await api('/api/prompts', { method:'POST', body });
      closeModal(); toast('저장되었습니다.'); done();
    });
}

function runPrompt(p) {
  const vars = [...String(p.user_template||'').matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]);
  const uniq = [...new Set(vars)];
  openModal(`대본 생성 · ${esc(p.name)}`, `
    <div class="muted" style="font-size:12px;margin-bottom:6px">${p.provider.toUpperCase()}${p.model?` · ${esc(p.model)}`:''}</div>
    ${uniq.length ? uniq.map(v => `<label>${v}</label><input id="var_${v}" placeholder="${v} 값 입력"/>`).join('')
      : '<div class="muted">템플릿에 변수가 없습니다. 그대로 생성합니다.</div>'}
    <div id="genOut"></div>`,
    async () => {
      const out = $('#genOut');
      out.innerHTML = `<div class="muted" style="margin-top:12px">생성 중…</div>`;
      const vmap = {}; uniq.forEach(v => vmap[v] = ($('#var_' + v)?.value || ''));
      try {
        const r = await api('/api/ai/generate', { method:'POST', body:{ prompt_id: p.id, vars: vmap }});
        out.innerHTML = `<div class="section-title">생성 결과 ${statusPill(r.status==='mock'?'MOCK':'완료')}</div><div class="ai-out">${esc(r.output)}</div>`;
      } catch (e) { out.innerHTML = `<div class="ai-out" style="color:var(--red)">${esc(e.message)}</div>`; }
      return false; // 모달 유지
    }, '생성 ▶');
}

// ───────── 고객 관리 (관리자) ─────────
async function viewCustomers(main) {
  const rows = await api('/api/customers');
  main.innerHTML = topbar('고객 관리') + `<div class="card"><table>
    <thead><tr><th>번호</th><th>고객명</th><th>상품</th><th>월 계약금액</th><th>계약회차</th><th>월 제작수</th><th>비고</th><th></th></tr></thead>
    <tbody>${rows.map(c=>`<tr><td class="mono">${esc(c.id)}</td><td><b>${esc(c.name)}</b></td>
      <td><span class="pill blue">${esc(c.product)}</span></td><td>${esc(c.monthly_amount)}</td>
      <td>${esc(c.contract_rounds)}</td><td>${c.monthly_qty??'-'}</td><td class="muted">${esc(c.note||'')}</td>
      <td><button class="btn ghost sm" data-go="${c.id}">현황 보기</button></td></tr>`).join('')}</tbody></table></div>`;
  main.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { state.ctx.customer_id = b.dataset.go; renderShell('uploads'); });
}

// ───────── 모달 ─────────
function openModal(title, bodyHtml, onSave, saveLabel = '저장') {
  closeModal();
  const bg = document.createElement('div');
  bg.className = 'modal-bg'; bg.id = 'modalBg';
  bg.innerHTML = `<div class="modal"><div class="modal-head"><h3>${title}</h3><button class="x" id="mClose">×</button></div>
    <div class="modal-body">${bodyHtml}</div>
    <div class="modal-foot"><button class="btn secondary" id="mCancel">닫기</button>
    ${onSave ? `<button class="btn" id="mSave">${saveLabel}</button>` : ''}</div></div>`;
  document.body.appendChild(bg);
  bg.onclick = (e) => { if (e.target === bg) closeModal(); };
  $('#mClose').onclick = closeModal; $('#mCancel').onclick = closeModal;
  if (onSave) $('#mSave').onclick = async () => { try { await onSave(); } catch (e) { toast(e.message, true); } };
}
function closeModal() { const m = $('#modalBg'); if (m) m.remove(); }

boot();
