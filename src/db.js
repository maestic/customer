// 데이터베이스 초기화 및 접근 계층
// Node.js 내장 node:sqlite 사용 (별도 npm 설치 불필요)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');
mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.MAESTIC_DB || join(dataDir, 'maestic.db');

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      username   TEXT UNIQUE NOT NULL,
      pw_hash    TEXT NOT NULL,
      pw_salt    TEXT NOT NULL,
      name       TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id            TEXT PRIMARY KEY,            -- 고객번호 (예: '012')
      name          TEXT NOT NULL,               -- 고객명
      product       TEXT,                        -- 가입상품 (콘텐츠형/성장형/제휴형/기업형)
      monthly_amount TEXT,                       -- 월 계약금액(문자 허용: '사업제휴' 등)
      contract_rounds TEXT,                      -- 계약회차(개월)
      monthly_qty   INTEGER,                     -- 월 제작갯수
      pin_hash      TEXT NOT NULL,
      pin_salt      TEXT NOT NULL,
      note          TEXT,
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token        TEXT PRIMARY KEY,
      subject_type TEXT NOT NULL,                -- 'admin' | 'customer'
      subject_id   TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at   TEXT NOT NULL
    );

    -- 월별/주차별 업로드 현황
    CREATE TABLE IF NOT EXISTS upload_status (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id   TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      year          INTEGER NOT NULL,
      month         INTEGER NOT NULL,
      week          INTEGER NOT NULL,            -- 1~4
      weekly_qty    TEXT,                        -- 주간제작수량
      upload_cycle  TEXT,                        -- 업로드 주기
      contract_round TEXT,                       -- 계약회차
      produced      TEXT,                        -- 제작갯수
      cumulative    TEXT,                        -- 제작누적
      scheduled     TEXT,                        -- 예약업로드 (Y/미진행/검수중 등)
      subscribers   INTEGER,                     -- 현재구독자
      memo          TEXT,                        -- 고객요청 및 메모
      updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(customer_id, year, month, week)
    );

    -- 기사 Pick 세트(주차 단위 묶음)
    CREATE TABLE IF NOT EXISTS pick_sets (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      title       TEXT,
      year        INTEGER NOT NULL,
      month       INTEGER NOT NULL,
      week        INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'open',  -- open | selected | closed
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 기사 항목 (관리자 추천 최대 10 + 고객 입력 최대 5)
    CREATE TABLE IF NOT EXISTS articles (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      set_id     INTEGER NOT NULL REFERENCES pick_sets(id) ON DELETE CASCADE,
      source     TEXT NOT NULL,                  -- 'admin' | 'customer'
      title      TEXT NOT NULL,
      url        TEXT,
      summary    TEXT,
      selected   INTEGER NOT NULL DEFAULT 0,     -- 고객 선택 여부 (최대 5)
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 대본 (업로드/검토/수정 의견)
    CREATE TABLE IF NOT EXISTS scripts (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      article_id  INTEGER REFERENCES articles(id) ON DELETE SET NULL,
      title       TEXT NOT NULL,
      content     TEXT NOT NULL,
      version     INTEGER NOT NULL DEFAULT 1,
      status      TEXT NOT NULL DEFAULT 'uploaded', -- uploaded | review | revision | approved
      author_type TEXT NOT NULL,                 -- 'admin' | 'customer'
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 대본 검토 의견
    CREATE TABLE IF NOT EXISTS script_reviews (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      script_id     INTEGER NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
      reviewer_type TEXT NOT NULL,               -- 'admin' | 'customer'
      comment       TEXT NOT NULL,
      decision      TEXT,                         -- approve | revise | comment
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 고객별 AI 프롬프트
    CREATE TABLE IF NOT EXISTS ai_prompts (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id   TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      provider      TEXT NOT NULL DEFAULT 'gpt',  -- gpt | claude
      model         TEXT,
      system_prompt TEXT,
      user_template TEXT,                         -- {{topic}} 등 변수 치환
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- AI 생성 실행 로그 (GPT/Claude 연동 구조)
    CREATE TABLE IF NOT EXISTS ai_runs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      prompt_id   INTEGER REFERENCES ai_prompts(id) ON DELETE SET NULL,
      provider    TEXT NOT NULL,
      model       TEXT,
      input       TEXT,
      output      TEXT,
      status      TEXT NOT NULL DEFAULT 'done',  -- done | mock | error
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_upload_cust ON upload_status(customer_id, year, month);
    CREATE INDEX IF NOT EXISTS idx_pick_cust ON pick_sets(customer_id);
    CREATE INDEX IF NOT EXISTS idx_script_cust ON scripts(customer_id);
    CREATE INDEX IF NOT EXISTS idx_prompt_cust ON ai_prompts(customer_id);
  `);
}
