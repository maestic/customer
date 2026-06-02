// 시드 데이터 - 업로드된 엑셀(마에스틱 고객현황 / 업로드 관리 2026년 3월)에서 추출
import { db, migrate } from './db.js';
import { hashSecret } from './auth.js';

// 고객 마스터 + 데모 PIN (4자리). 운영 전 반드시 변경하세요.
const CUSTOMERS = [
  { id: '000', name: '책책책',       product: '성장형',   amount: '자체 영업용 채널', rounds: '-',  qty: 20, pin: '0000', note: '본사 영업용' },
  { id: '001', name: '어비PE',       product: '콘텐츠형', amount: '-',            rounds: '-',  qty: 20, pin: '1001', note: '' },
  { id: '011', name: '법무법인오현', product: '콘텐츠형', amount: '1,100,000',     rounds: '12', qty: 20, pin: '1011', note: '' },
  { id: '012', name: '뉴스덕',       product: '성장형',   amount: '1,100,000',     rounds: '18', qty: 8,  pin: '1012', note: '콘텐츠형→성장형 변경(비용 동일, 수량 조정)' },
  { id: '017', name: '엘사국제학교', product: '제휴형',   amount: '사업제휴 관계', rounds: '8',  qty: 8,  pin: '1017', note: '' },
  { id: '018', name: '한석준',       product: '제휴형',   amount: '사업제휴 관계', rounds: '-',  qty: 20, pin: '1018', note: '' },
  { id: '020', name: '법무법인진솔', product: '성장형',   amount: '3,300,000',     rounds: '3',  qty: 20, pin: '1020', note: '' },
  { id: '021', name: '도서출판크레타', product: '성장형', amount: '-',            rounds: '-',  qty: 8,  pin: '1021', note: '휴식 후 재개 예정' },
  { id: '022', name: '부산광역시',   product: '기업형',   amount: '7,700,000',     rounds: '2',  qty: 20, pin: '1022', note: '1회차 계약 할인 550만원' },
  { id: '023', name: '글로비세무',   product: '제휴형',   amount: '서비스 체험기간', rounds: '1', qty: 20, pin: '1023', note: '제휴(콘텐츠형) 3개월 진행' },
];

// 2026년 3월 주차별 업로드 현황 [customer_id, week, {필드}]
const UPLOADS = [
  // 어비PE
  ['001', 1, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '5', cumulative: '-', scheduled: 'Y', subscribers: 1295, memo: '' }],
  ['001', 2, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '-', cumulative: '-', scheduled: '미진행', subscribers: 2170, memo: '제작홀딩' }],
  ['001', 3, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '-', cumulative: '-', scheduled: '미진행', subscribers: 2175, memo: '제작홀딩' }],
  ['001', 4, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '-', cumulative: '-', scheduled: 'Y', subscribers: 2170, memo: '' }],
  // 법무법인오현
  ['011', 1, { weekly_qty: '요청시', upload_cycle: '검수후', contract_round: '-', produced: '-', cumulative: '-', scheduled: '미진행', subscribers: 3652, memo: '약 2주간, 미검수 및 뉴스픽 미진행' }],
  ['011', 2, { weekly_qty: '요청시', upload_cycle: '검수후', contract_round: '-', produced: '회신중', cumulative: '-', scheduled: '미진행', subscribers: 3650, memo: '지난 1월5주차 제작분 업로드 및 수정 제작' }],
  ['011', 3, { weekly_qty: '요청시', upload_cycle: '검수후', contract_round: '-', produced: '수정제작완', cumulative: '-', scheduled: '검수중', subscribers: 3680, memo: '아바타음성 이슈 해결, 1월5주차 수정제작' }],
  ['011', 4, { weekly_qty: '요청시', upload_cycle: '검수후', contract_round: '-', produced: '5', cumulative: '-', scheduled: '검수중', subscribers: 3700, memo: '검수완료 후 예약업 진행' }],
  // 뉴스덕
  ['012', 1, { weekly_qty: '2개', upload_cycle: '화,금', contract_round: '17', produced: '2', cumulative: '6', scheduled: 'Y', subscribers: 13630, memo: '' }],
  ['012', 2, { weekly_qty: '2개', upload_cycle: '화,금', contract_round: '17', produced: '2', cumulative: '8(완)', scheduled: 'Y', subscribers: 13626, memo: '알고리즘 적용시점' }],
  ['012', 3, { weekly_qty: '2개', upload_cycle: '화,금', contract_round: '18', produced: '2', cumulative: '2', scheduled: 'Y', subscribers: 14300, memo: '알고리즘 적용완료(신규 구독자 약 400명 증가)' }],
  ['012', 4, { weekly_qty: '2개', upload_cycle: '화,금', contract_round: '18', produced: '2', cumulative: '4', scheduled: 'Y', subscribers: 14300, memo: '' }],
  // 엘사국제학교
  ['017', 1, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '7', produced: '5', cumulative: '20(완)', scheduled: 'Y', subscribers: 154682, memo: '회차마감' }],
  ['017', 2, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '8', produced: '2', cumulative: '2', scheduled: 'Y', subscribers: 154000, memo: '' }],
  ['017', 3, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '8', produced: '2', cumulative: '4', scheduled: 'Y', subscribers: 153000, memo: '' }],
  ['017', 4, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '8', produced: '2', cumulative: '6', scheduled: 'Y', subscribers: 153000, memo: '' }],
  // 한석준
  ['018', 1, { weekly_qty: '요청시', upload_cycle: '월~금', contract_round: '-', produced: '-', cumulative: '-', scheduled: '미진행', subscribers: 71675, memo: '' }],
  ['018', 2, { weekly_qty: '요청시', upload_cycle: '월~금', contract_round: '-', produced: '회신중', cumulative: '-', scheduled: '미진행', subscribers: 71800, memo: '' }],
  ['018', 3, { weekly_qty: '요청시', upload_cycle: '월~금', contract_round: '-', produced: '회신중', cumulative: '-', scheduled: '미진행', subscribers: 72000, memo: '' }],
  ['018', 4, { weekly_qty: '요청시', upload_cycle: '월~금', contract_round: '-', produced: '회신중', cumulative: '-', scheduled: '미진행', subscribers: 72100, memo: '' }],
  // 법무법인진솔
  ['020', 1, { weekly_qty: '5개', upload_cycle: '검수후', contract_round: '3', produced: '-', cumulative: '15', scheduled: '미진행', subscribers: 1295, memo: '성장알고리즘 적용시점' }],
  ['020', 2, { weekly_qty: '5개', upload_cycle: '검수후', contract_round: '3', produced: '대본검수중', cumulative: '-', scheduled: '미진행', subscribers: 1404, memo: '' }],
  ['020', 3, { weekly_qty: '5개', upload_cycle: '검수후', contract_round: '3', produced: '검수중', cumulative: '20(완)', scheduled: '검수중', subscribers: 1400, memo: '3월 1주차 분으로 진행함.' }],
  ['020', 4, { weekly_qty: '5개', upload_cycle: '검수후', contract_round: '3', produced: '검수중', cumulative: '20(완)', scheduled: '검수중', subscribers: 1400, memo: '미검수로 예약업 대기(리마인드 완료)' }],
  // 책책책
  ['000', 1, { weekly_qty: '10개', upload_cycle: '월~금', contract_round: '-', produced: '10', cumulative: '-', scheduled: 'Y', subscribers: 13601, memo: '' }],
  ['000', 2, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '5', cumulative: '-', scheduled: 'Y', subscribers: 13598, memo: '' }],
  ['000', 3, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '5', cumulative: '-', scheduled: 'Y', subscribers: 13600, memo: '썸네일 변경완료' }],
  ['000', 4, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '-', produced: '5', cumulative: '-', scheduled: 'Y', subscribers: 13600, memo: '' }],
  // 부산광역시
  ['022', 1, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '1', produced: '4', cumulative: '18(완)', scheduled: 'Y', subscribers: 56604, memo: '알고리즘 적용완료(신규 구독자 약 300명 증가)' }],
  ['022', 2, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '2', produced: '4', cumulative: '4', scheduled: 'Y', subscribers: 56742, memo: '2회차 시작, 금주 제작(광고홍보재단계약)' }],
  ['022', 3, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '2', produced: '4', cumulative: '8', scheduled: 'Y', subscribers: 56900, memo: '이번주 제작분 이번주 업로드' }],
  ['022', 4, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '2', produced: '4', cumulative: '12', scheduled: 'Y', subscribers: 57000, memo: '' }],
  // 글로비세무
  ['023', 1, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '1', produced: '5', cumulative: '15', scheduled: 'Y', subscribers: 7, memo: '제휴(콘텐츠형) 3개월 진행, 미리 고지' }],
  ['023', 2, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '1', produced: '5', cumulative: '20(완)', scheduled: 'Y', subscribers: 10, memo: '제휴(콘텐츠형) 3개월 진행, 미리 고지' }],
  ['023', 3, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '2', produced: '5', cumulative: '5', scheduled: 'Y', subscribers: 13, memo: '제휴(콘텐츠형) 3개월 진행, 미리 고지' }],
  ['023', 4, { weekly_qty: '5개', upload_cycle: '월~금', contract_round: '2', produced: '5', cumulative: '10', scheduled: 'Y', subscribers: 13, memo: '제휴(콘텐츠형) 3개월 진행, 미리 고지' }],
];

// 고객별 기본 AI 프롬프트 예시
const PROMPTS = [
  { cust: '012', name: '뉴스 쇼츠 대본(성장형)', provider: 'gpt', model: 'gpt-4o-mini',
    system: '너는 뉴스 채널 전용 유튜브 쇼츠 대본 작가다. 45초 분량, 강력한 훅으로 시작하고 사실관계를 정확히 전달하며 출처를 표기한다.',
    user: '다음 주제로 유튜브 쇼츠 대본을 작성해줘.\n주제: {{topic}}\n참고 기사: {{url}}' },
  { cust: '011', name: '법률 콘텐츠 대본', provider: 'claude', model: 'claude-sonnet-4-6',
    system: '너는 법무법인 채널의 쇼츠 대본 작가다. 어려운 법률 용어를 일반인이 이해하기 쉽게 풀어 설명하되, 오해의 소지가 없도록 정확하게 작성한다.',
    user: '주제: {{topic}}\n대상 시청자: 법률 비전문가\n분량: 40초' },
  { cust: '022', name: '지자체 정책 홍보 대본', provider: 'gpt', model: 'gpt-4o-mini',
    system: '너는 지방자치단체 공식 채널의 쇼츠 대본 작가다. 신뢰감 있고 친근한 톤으로 정책/행사 정보를 전달한다.',
    user: '정책/행사명: {{topic}}\n핵심 혜택: {{benefit}}' },
];

function upsertCustomer(c) {
  const { hash, salt } = hashSecret(c.pin);
  db.prepare(`
    INSERT INTO customers (id, name, product, monthly_amount, contract_rounds, monthly_qty, pin_hash, pin_salt, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name, product=excluded.product, monthly_amount=excluded.monthly_amount,
      contract_rounds=excluded.contract_rounds, monthly_qty=excluded.monthly_qty, note=excluded.note
  `).run(c.id, c.name, c.product, c.amount, c.rounds, c.qty, hash, salt, c.note);
}

export function seed({ reset = false } = {}) {
  migrate();

  if (reset) {
    for (const t of ['ai_runs', 'ai_prompts', 'script_reviews', 'scripts', 'articles', 'pick_sets', 'upload_status', 'sessions']) {
      db.exec(`DELETE FROM ${t};`);
    }
  }

  // 관리자
  const adminExists = db.prepare('SELECT 1 FROM admins WHERE username = ?').get('admin');
  if (!adminExists) {
    const { hash, salt } = hashSecret('maestic2026');
    db.prepare('INSERT INTO admins (username, pw_hash, pw_salt, name) VALUES (?, ?, ?, ?)')
      .run('admin', hash, salt, '마에스틱 관리자');
  }

  for (const c of CUSTOMERS) upsertCustomer(c);

  const hasUploads = db.prepare('SELECT COUNT(*) n FROM upload_status').get().n;
  if (reset || !hasUploads) {
    const stmt = db.prepare(`
      INSERT INTO upload_status (customer_id, year, month, week, weekly_qty, upload_cycle, contract_round, produced, cumulative, scheduled, subscribers, memo)
      VALUES (@customer_id, 2026, 3, @week, @weekly_qty, @upload_cycle, @contract_round, @produced, @cumulative, @scheduled, @subscribers, @memo)
      ON CONFLICT(customer_id, year, month, week) DO UPDATE SET
        weekly_qty=excluded.weekly_qty, upload_cycle=excluded.upload_cycle, contract_round=excluded.contract_round,
        produced=excluded.produced, cumulative=excluded.cumulative, scheduled=excluded.scheduled,
        subscribers=excluded.subscribers, memo=excluded.memo, updated_at=datetime('now')
    `);
    for (const [cid, week, f] of UPLOADS) {
      stmt.run({ customer_id: cid, week, ...f });
    }
  }

  // 데모 프롬프트
  const hasPrompts = db.prepare('SELECT COUNT(*) n FROM ai_prompts').get().n;
  if (reset || !hasPrompts) {
    const ps = db.prepare(`INSERT INTO ai_prompts (customer_id, name, provider, model, system_prompt, user_template) VALUES (?, ?, ?, ?, ?, ?)`);
    for (const p of PROMPTS) ps.run(p.cust, p.name, p.provider, p.model, p.system, p.user);
  }

  // 데모 기사 Pick 세트 (뉴스덕)
  const hasPicks = db.prepare('SELECT COUNT(*) n FROM pick_sets').get().n;
  if (reset || !hasPicks) {
    const setId = db.prepare(`INSERT INTO pick_sets (customer_id, title, year, month, week, status) VALUES (?, ?, 2026, 3, 4, 'open')`)
      .run('012', '3월 4주차 기사 Pick').lastInsertRowid;
    const a = db.prepare(`INSERT INTO articles (set_id, source, title, url, summary) VALUES (?, ?, ?, ?, ?)`);
    const adminArticles = [
      ['기준금리 동결 결정, 시장 반응은?', 'https://example.com/news/1', '한국은행 금리 동결 배경과 전망'],
      ['전세사기 특별법 개정안 통과', 'https://example.com/news/2', '피해자 구제 범위 확대'],
      ['청년 도약계좌 가입 조건 변경', 'https://example.com/news/3', '소득 기준 완화'],
      ['AI 저작권 가이드라인 발표', 'https://example.com/news/4', '생성형 AI 콘텐츠 권리 정리'],
      ['부동산 공시가격 현실화 로드맵', 'https://example.com/news/5', '보유세 영향 분석'],
    ];
    for (const [t, u, s] of adminArticles) a.run(setId, 'admin', t, u, s);
  }

  const summary = {
    admins: db.prepare('SELECT COUNT(*) n FROM admins').get().n,
    customers: db.prepare('SELECT COUNT(*) n FROM customers').get().n,
    uploads: db.prepare('SELECT COUNT(*) n FROM upload_status').get().n,
    prompts: db.prepare('SELECT COUNT(*) n FROM ai_prompts').get().n,
  };
  return summary;
}

// CLI: node src/seed.js --reset
if (import.meta.url === `file://${process.argv[1]}`) {
  const reset = process.argv.includes('--reset');
  const s = seed({ reset });
  console.log('시드 완료:', s);
  console.log('\n로그인 정보 ─────────────────');
  console.log('  관리자: admin / maestic2026');
  console.log('  고객(고객번호/PIN): ' + CUSTOMERS.map((c) => `${c.id}:${c.pin}`).join('  '));
}
