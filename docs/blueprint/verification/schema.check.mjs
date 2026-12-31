// Design check for ../schema.sql on an embedded Postgres. Not application code.
// Run in a scratch folder: npm i @electric-sql/pglite, then node schema.check.mjs <path to schema.sql> [volume]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; grant usage on schema auth to authenticated, service_role;
create table auth.users(id uuid primary key);
create table auth.mfa_factors(user_id uuid, status text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
grant execute on all functions in schema auth to authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;`);
await db.exec(readFileSync(process.argv[2], 'utf8'));
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' -> ' + JSON.stringify(x))); };
const A = uuid(), B = uuid();
await db.query('insert into auth.users values ($1),($2)', [A, B]);
let who = A, aal = 'aal1', role = 'authenticated';
const q = (sql, args = []) => db.transaction(async t => {
  await t.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: who, aal })]);
  if (role) await t.exec(`set local role ${role}`);
  return (await t.query(sql, args)).rows;
});
const bad = async (n, sql, args, re) => { try { await q(sql, args); ok(n, false, 'was allowed'); } catch (e) { ok(n, !re || re.test(e.message), e.message); } };
const rec = async p => (await q('select record_transaction($1) id', [{ client_ref: uuid(), occurred_on: '2026-06-10', ...p }]))[0].id;
const badRec = (n, p, re) => bad(n, 'select record_transaction($1)', [{ client_ref: uuid(), occurred_on: '2026-06-10', ...p }], re);
const bal = async id => Number((await q('select balance_minor b from account_balances where account_id=$1', [id]))[0].b);
const sum = async (f = '2026-06-01', t = '2026-06-30') => { const r = (await q('select * from period_summary($1,$2)', [f, t]))[0]; return [Number(r.income_minor), Number(r.expense_minor), Number(r.net_minor), r.savings_rate_bp]; };
const nw = async (d = '2026-12-31') => { const r = (await q('select * from net_worth($1)', [d]))[0]; return [Number(r.assets_minor), Number(r.liabilities_minor), Number(r.net_minor), Number(r.liquid_minor), r.uses_booked_rate]; };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
const acct = async p => { const id = uuid(); const o = p.open; delete p.open; await q('select create_account($1)', [{ id, currency: 'GHS', ...p, ...(o ? { opening: { client_ref: uuid(), occurred_on: '2026-06-01', direction: 'increase', ...o } } : {}) }]); return id; };
const cat = async c => (await q('select id from categories where template_code=$1', [c]))[0].id;

ok('signup copies categories', (await q('select count(*)::int n from categories'))[0].n === 23);
const momo = await acct({ name: 'MoMo', type: 'mobile_money', open: { amount_minor: '100000' } });
const bank = await acct({ name: 'Bank', type: 'bank_current' });
const save = await acct({ name: 'Savings', type: 'bank_savings' });
const loan = await acct({ name: 'Loan', type: 'loan', counterparty: 'Kofi' });
const usd = await acct({ name: 'USD', type: 'bank_current', currency: 'USD' });
const [sal, groc, fuel, fees, food, intr] = await Promise.all(['salary', 'groceries', 'fuel', 'fees', 'food', 'debt_interest'].map(cat));
eq('opening balance is not income', await sum(), [0, 0, 0, null]);
await rec({ kind: 'income', account_id: bank, amount_minor: '420000', lines: [{ category_id: sal, amount_minor: '420000' }] });
const exp = await rec({ kind: 'expense', account_id: bank, amount_minor: '30000', lines: [{ category_id: groc, amount_minor: '20000' }, { category_id: fuel, amount_minor: '10000' }] });
eq('income and split expense', await sum(), [420000, 30000, 390000, 9286]);
await rec({ kind: 'transfer', account_id: bank, to_account_id: momo, amount_minor: '50000', fee_minor: '500', fee_category_id: fees });
eq('transfer adds only its fee to expenses', await sum(), [420000, 30500, 389500, 9274]);
eq('transfer balances', [await bal(bank), await bal(momo)], [339500, 150000]);
await rec({ kind: 'debt_disbursement', account_id: loan, to_account_id: bank, amount_minor: '200000' });
eq('borrowing is not income', (await sum())[0], 420000);
eq('borrowing leaves net worth unchanged', await nw(), [689500, 200000, 489500, 689500, false]);
await rec({ kind: 'debt_repayment', account_id: bank, to_account_id: loan, amount_minor: '50000', fee_minor: '2000', fee_category_id: intr });
eq('repayment: only interest is an expense', [await bal(loan), (await sum())[1]], [-150000, 32500]);
const disb = (await q("select id from transactions where kind='debt_disbursement'"))[0].id;
await bad('repaid loan cannot lose its disbursement', 'select reverse_transaction($1,$2,$3)', [disb, 'wrong', uuid()], /beyond what was borrowed/);
await q('select correct_transaction($1,$2,$3,$4)', [disb, { client_ref: uuid(), kind: 'debt_disbursement', occurred_on: '2026-06-10', account_id: loan, to_account_id: bank, amount_minor: '200000' }, 'same amount', uuid()]);
eq('disbursement can still be corrected', await bal(loan), -150000);
await badRec('over-repayment blocked', { kind: 'debt_repayment', account_id: bank, to_account_id: loan, amount_minor: '150001' }, /outstanding/);
await badRec('plain transfer to a loan blocked', { kind: 'transfer', account_id: bank, to_account_id: loan, amount_minor: '1' }, /debt transaction/);
const goal = (await q(`insert into goals(user_id,name,target_minor,currency) values ($1,'Laptop',500000,'GHS') returning id`, [A]))[0].id;
const sc = await rec({ kind: 'savings_contribution', account_id: bank, to_account_id: save, amount_minor: '60000', goal_id: goal });
eq('saving is not spending', (await sum())[1], 32500);
eq('earmark recorded', Number((await q('select allocated_minor a from account_balances where account_id=$1', [save]))[0].a), 60000);
const sw = await rec({ kind: 'savings_withdrawal', account_id: save, to_account_id: bank, amount_minor: '10000', goal_id: goal });
await bad('contribution already spent cannot be reversed', 'select reverse_transaction($1,$2,$3)', [sc, 'undo', uuid()], /already left/);
await q('select reverse_transaction($1,$2,$3)', [sw, 'undo withdrawal', uuid()]);
await badRec('cannot withdraw more than goal holds', { kind: 'savings_withdrawal', account_id: save, to_account_id: bank, amount_minor: '60001', goal_id: goal }, /does not hold/);
await bad('cannot earmark money that is not there', 'select allocate_to_goal($1,$2,$3,$4)', [goal, save, 1, uuid()], /unallocated/);
const ref1 = await rec({ kind: 'refund', account_id: bank, amount_minor: '5000', refund_of: exp, lines: [{ category_id: groc, amount_minor: '5000' }] });
eq('refund lowers expenses, not income', (await sum()).slice(0, 2), [420000, 27500]);
await badRec('refund cap per category', { kind: 'refund', account_id: bank, amount_minor: '15001', refund_of: exp, lines: [{ category_id: groc, amount_minor: '15001' }] }, /more than the original/);
await bad('expense with live refund cannot be reversed', 'select reverse_transaction($1,$2,$3)', [exp, 'wrong', uuid()], /refunds first/);
await q('select reverse_transaction($1,$2,$3)', [ref1, 'mistake', uuid()]);
const fixed = (await q('select correct_transaction($1,$2,$3,$4) id', [exp, { client_ref: uuid(), kind: 'expense', occurred_on: '2026-06-11', account_id: bank, amount_minor: '25000', lines: [{ category_id: groc, amount_minor: '25000' }] }, 'wrong amount', uuid()]))[0].id;
eq('correction restates the period', (await sum())[1], 27500);
ok('original kept, hidden from live list', (await q('select count(*)::int n from transactions where id=$1', [exp]))[0].n === 1 && (await q('select count(*)::int n from live_transactions where id=$1', [exp]))[0].n === 0);
await bad('cannot reverse twice', 'select reverse_transaction($1,$2,$3)', [exp, 'again', uuid()], /Already/);
await q('select reverse_transaction($1,$2,$3)', [sc, 'undo saving', uuid()]);
eq('reversal releases the earmark', Number((await q('select allocated_minor a from account_balances where account_id=$1', [save]))[0].a), 0);
const cr = uuid(), body = { kind: 'expense', client_ref: cr, account_id: bank, amount_minor: '100', lines: [{ category_id: groc, amount_minor: '100' }] };
ok('retry returns the same transaction', await rec(body) === await rec(body));
await badRec('same key, different body rejected', { ...body, amount_minor: '200' }, /already used/);
// currency
const x = await rec({ kind: 'transfer', account_id: bank, to_account_id: usd, amount_minor: '12345', to_amount_minor: '1000' });
eq('fx transfer keeps base value', [await bal(usd), (await q(`select sum(base_minor)::int s from postings where transaction_id=$1`, [x]))[0].s], [1000, 0]);
await badRec('foreign expense needs a rate', { kind: 'expense', account_id: usd, amount_minor: '100', lines: [{ category_id: groc, amount_minor: '100' }] }, /exchange rate/);
const f3 = await rec({ kind: 'expense', account_id: usd, amount_minor: '100', rate: '12.3457', lines: [{ category_id: groc, amount_minor: '33' }, { category_id: fuel, amount_minor: '33' }, { category_id: fees, amount_minor: '34' }] });
eq('split fx rounding sums exactly', (await q('select sum(base_minor)::int s, sum(amount_minor)::int a from postings where transaction_id=$1', [f3]))[0], { s: 0, a: 0 });
ok('missing rate is flagged', (await nw())[4] === true);
await q(`insert into exchange_rates(user_id,currency,as_of,rate) values ($1,'USD','2026-06-30',15)`, [A]);
ok('rate clears the flag', (await nw())[4] === false);
// remaining rows of the accounting table
const card = await acct({ name: 'Card', type: 'credit_card' }), friend = await acct({ name: 'Ama', type: 'receivable', counterparty: 'Ama' });
const before = await sum(), n0 = (await nw())[2];
const buy = await rec({ kind: 'expense', account_id: card, amount_minor: '8000', lines: [{ category_id: groc, amount_minor: '8000' }] });
await rec({ kind: 'transfer', account_id: bank, to_account_id: card, amount_minor: '8000' });
eq('card purchase then payment is one expense', [(await sum())[1] - before[1], (await nw())[2] - n0, await bal(card)], [8000, -8000, 0]);
await rec({ kind: 'debt_disbursement', account_id: bank, to_account_id: friend, amount_minor: '10000' });
eq('lending changes neither expenses nor net worth', [(await sum())[1] - before[1], (await nw())[2] - n0], [8000, -8000]);
await rec({ kind: 'expense', account_id: loan, amount_minor: '3000', lines: [{ category_id: intr, amount_minor: '3000' }] });
eq('interest added by the lender', [await bal(loan), (await sum())[1] - before[1]], [-153000, 11000]);
await rec({ kind: 'adjustment', account_id: momo, amount_minor: '1200', direction: 'decrease' });
eq('adjustment is outside expenses', [(await sum())[1] - before[1], (await nw())[2] - n0], [11000, -12200]);
const r1 = uuid(), r2 = uuid(), fix = () => q('select correct_transaction($1,$2,$3,$4) id', [buy, { client_ref: r2, kind: 'expense', occurred_on: '2026-06-10', account_id: card, amount_minor: '8000', lines: [{ category_id: fuel, amount_minor: '8000' }] }, 'wrong category', r1]);
ok('retrying a correction returns the same replacement', (await fix())[0].id === (await fix())[0].id);
await q(`insert into exchange_rates(user_id,currency,as_of,rate) values ($1,'XOF','2026-06-01',0.02)`, [A]);
const cfa = await acct({ name: 'CFA', type: 'cash', currency: 'XOF', open: { amount_minor: '5000', rate: '0.02' } });
eq('currency without decimals converts correctly', Number((await q('select book_base_minor b from account_balances where account_id=$1', [cfa]))[0].b), 10000);
// validation
for (const [n, p, re] of [
  ['zero', { amount_minor: '0' }, /positive/], ['negative', { amount_minor: '-5' }, /positive/], ['decimal', { amount_minor: '1.5' }, /positive/],
  ['future date', { occurred_on: '2999-01-01' }, /Future/], ['lines mismatch', { lines: [{ category_id: groc, amount_minor: '99' }] }, /add up/],
  ['income category on expense', { lines: [{ category_id: sal, amount_minor: '100' }] }, /wrong kind/]])
  await badRec('rejects ' + n, { kind: 'expense', account_id: bank, amount_minor: '100', lines: [{ category_id: groc, amount_minor: '100' }], ...p }, re);
await badRec('opening balance not via public api', { kind: 'opening_balance', account_id: bank, amount_minor: '1', direction: 'increase' }, /Not a user/);
await bad('archive with balance blocked', 'select archive_account($1)', [bank], /remaining balance/);
// budgets
const bud = (await q(`insert into budgets(user_id,month) values ($1,'2026-06-01') returning id`, [A]))[0].id;
await q('insert into budget_lines(user_id,budget_id,category_id,limit_minor) values ($1,$2,$3,100)', [A, bud, food]);
await bad('no double budget parent+child', 'insert into budget_lines(user_id,budget_id,category_id,limit_minor) values ($1,$2,$3,100)', [A, bud, groc], /not both/);
// recurring
const rule = (await q(`insert into recurring_rules(user_id,name,kind,account_id,category_id,amount_minor,frequency,anchor_on) values ($1,'Rent','expense',$2,$3,1000,'monthly','2026-06-01') returning id`, [A, bank, groc]))[0].id;
role = null; const occ = (await q(`insert into recurring_occurrences(user_id,rule_id,due_on) values ($1,$2,'2026-06-01') returning id`, [A, rule]))[0].id; role = 'authenticated';
const pay = { client_ref: uuid(), occurred_on: '2026-06-01', kind: 'expense', account_id: bank, amount_minor: '1000', lines: [{ category_id: groc, amount_minor: '1000' }] };
const t1 = (await q('select settle_occurrence($1,$2) id', [occ, pay]))[0].id, t2 = (await q('select settle_occurrence($1,$2) id', [occ, { ...pay, client_ref: uuid() }]))[0].id;
ok('bill cannot be paid twice', t1 === t2);
await q('select reverse_transaction($1,$2,$3)', [t1, 'not paid', uuid()]);
ok('reversing payment reopens the bill', (await q('select status from recurring_occurrences where id=$1', [occ]))[0].status === 'due');
// tamper
await bad('client cannot insert postings', `insert into postings(user_id,transaction_id,occurred_on,account_id,amount_minor,currency,base_minor) values ($1,$2,'2026-06-10',$3,1,'GHS',1)`, [A, fixed, bank], /permission denied/);
await bad('client cannot change an amount', 'update postings set amount_minor=1', [], /permission denied/);
await bad('client cannot delete history', 'delete from transactions', [], /permission denied/);
await bad('client cannot change a date', `update transactions set occurred_on='2026-01-01'`, [], /permission denied/);
await q('update transactions set note=$1 where id=$2', ['hello', fixed]);
await bad('client cannot call internals', 'select app.record($1,$2)', [A, {}], /permission denied/);
await bad('client cannot purge', 'select purge_user($1)', [A], /permission denied/);
await bad('client cannot change base currency late', `select set_base_currency('USD')`, [], /fixed/);
await bad('client cannot shorten deletion grace', `insert into deletion_requests(user_id,execute_after) values ($1,now())`, [A], /permission denied/);
role = null;
await bad('even the owner cannot edit postings', 'update postings set amount_minor=amount_minor+1', [], /append-only/);
await bad('even the owner cannot append to a sealed transaction', `insert into postings(user_id,transaction_id,occurred_on,account_id,amount_minor,currency,base_minor) values ($1,$2,'2026-06-11',$3,1,'GHS',1)`, [A, fixed, bank], /sealed/);
await bad('unbalanced transaction fails at commit', `with t as (insert into transactions(user_id,kind,occurred_on,client_ref,request_hash) values ($1,'income','2026-06-10',$2,'x') returning id) select 1`, [A, uuid()], /balance/);
role = 'authenticated';
// isolation
who = B;
const tables = ['profiles', 'accounts', 'categories', 'goals', 'transactions', 'postings', 'goal_allocations', 'exchange_rates', 'debts', 'budgets', 'budget_lines', 'recurring_rules', 'recurring_occurrences', 'attachments', 'notifications', 'deletion_requests', 'audit_events', 'account_balances', 'live_transactions'];
let leak = []; for (const t of tables) if ((await q(`select count(*)::int n from ${t} where user_id=$1`, [A]))[0].n) leak.push(t);
eq('user B sees nothing of user A', leak, []);
const bAcc = await acct({ name: 'B cash', type: 'cash', open: { amount_minor: '1000' } });
await badRec('B cannot spend from A', { kind: 'expense', account_id: bank, amount_minor: '1', lines: [{ category_id: await cat('groceries'), amount_minor: '1' }] }, /Account not found/);
await badRec('B cannot use A category', { kind: 'expense', account_id: bAcc, amount_minor: '1', lines: [{ category_id: groc, amount_minor: '1' }] }, /Category/);
await bad('B cannot reverse A', 'select reverse_transaction($1,$2,$3)', [fixed, 'haha', uuid()], /not found/);
await bad('B cannot attach rule to A account', `insert into recurring_rules(user_id,name,kind,account_id,category_id,amount_minor,frequency,anchor_on) values ($1,'x','expense',$2,$3,1,'monthly','2026-06-01')`, [B, bank, await cat('groceries')], /foreign key/);
await bad('B cannot write rows as A', `insert into goals(user_id,name,target_minor,currency) values ($1,'x',1,'GHS')`, [A], /row-level security/);
role = 'anon'; await bad('anonymous sees nothing', 'select * from accounts', [], /permission denied/); await bad('anonymous cannot call the api', 'select record_transaction($1)', [{}], /permission denied/);
role = 'authenticated'; who = A;
// mfa
await db.query(`insert into auth.mfa_factors values ($1,'verified')`, [A]);
ok('second factor enforced on reads', (await q('select count(*)::int n from accounts'))[0].n === 0);
await badRec('second factor enforced on writes', body, /Not signed in/);
aal = 'aal2'; ok('aal2 session works', (await q('select count(*)::int n from accounts'))[0].n === 8);
// invariants
role = null;
ok('whole ledger sums to zero', (await q('select coalesce(sum(base_minor),0)::int s from postings'))[0].s === 0);
// reconciliation of net worth to flows (GHS only accounts at book)
const inv = (await q(`select (select sum(base_minor) from postings where account_id is not null and user_id=$1)::int a, (select -sum(base_minor) from postings where account_id is null and user_id=$1)::int b`, [A]))[0]; ok('net worth at book = opening + income - expenses + adjustments', inv.a === inv.b, inv);
// purge
await q('insert into deletion_requests(user_id,execute_after) values ($1, now()+interval \'1 day\')', [B]);
await bad('purge respects grace period', 'select purge_user($1)', [B], /No deletion/);
await q(`update deletion_requests set execute_after=now()-interval '1 minute'`); await q('select purge_user($1)', [B]);
let left = []; for (const t of tables) if ((await q(`select count(*)::int n from ${t} where user_id=$1`, [B]))[0].n) left.push(t);
eq('purge leaves nothing behind', left, []);
ok('purge spares others', (await q('select count(*)::int n from postings where user_id=$1', [A]))[0].n > 0);
// rate limit and security log
role = 'authenticated'; who = A;
const rl = []; for (let i = 0; i < 6; i++) rl.push((await q(`select check_rate_limit('export') r`))[0].r); eq('rate limit trips', rl, [true, true, true, true, true, false]);
await q(`select log_security_event('export')`); await bad('security log takes no free text', `select log_security_event('anything')`, [], /Unknown/);
role = null;
// fk index coverage
const un = await q(`select conrelid::regclass::text t, conname from pg_constraint c where contype='f' and connamespace='public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=any(c.conkey))`);
console.log('FKs with no leading index:', un.map(r => r.t + '.' + r.conname).join(', '));
// volume
if (process.argv[3] === 'volume') {
role = null;
await db.exec(`do $$ declare i int; u uuid := '${A}'; begin perform set_config('request.jwt.claims','{"sub":"${A}","aal":"aal2"}',true);
 for i in 1..6000 loop perform app.record(u, jsonb_build_object('client_ref',gen_random_uuid(),'kind','expense','occurred_on',(date '2026-12-30' - (i % 700))::text,'account_id','${bank}','amount_minor','100','lines',jsonb_build_array(jsonb_build_object('category_id','${groc}','amount_minor','100')))); end loop; end $$; `);
await db.exec('analyze'); role = 'authenticated';
for (const [n, s] of [['summary month', `select * from period_summary('2026-11-01','2026-11-30')`], ['net worth', `select * from net_worth('2026-12-31')`], ['balances', 'select * from account_balances'], ['by category', `select * from spending_by_category('2026-11-01','2026-11-30')`], ['feed 50', 'select * from live_transactions order by occurred_on desc, recorded_at desc, id limit 50']]) { const t = performance.now(); await q(s); console.log('6k tx,', n, Math.round(performance.now() - t) + 'ms'); }
}
console.log((await db.query('select version()')).rows[0].version.slice(0, 20), `pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
