// اختبارات الميزانية: الدورة، الحد اليومي والترحيل، الالتزامات، التقارير
import assert from 'node:assert/strict';
import { cycleKey, investAmount, investmentsPlanned, cycleFor, today, commitmentStatus, cycleReport, bucketOf, habits, matchCommitment, commitmentSignature, extractTarget } from '../js/budget.js';
import { parseSMS } from '../js/parser.js';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('✓', name); } catch (e) { fail++; console.log('✗', name, '—', e.message); } };
const D = (s) => new Date(s);

t('الدورة: راتب ٢٧ واليوم ٢٣ نوفمبر ← من ٢٧ أكتوبر لين ٢٥ نوفمبر', () => {
  const c = cycleFor(D('2026-11-23T10:00'), 27);
  assert.equal(c.start.toDateString(), D('2026-10-27T00:00').toDateString());
  assert.equal(c.end.toDateString(), D('2026-11-26T00:00').toDateString()); // ٢٧ نوفمبر جمعة ← الراتب الخميس
  assert.equal(c.days, 30);
});
t('الدورة: يوم الراتب نفسه يبدأ دورة جديدة', () => {
  assert.equal(cycleFor(D('2026-10-27T08:00'), 27).start.getDate(), 27);
  assert.equal(cycleFor(D('2026-10-27T08:00'), 27).start.getMonth(), 9);
});
t('الويكند: ٢٧ نوفمبر ٢٠٢٦ جمعة ← الراتب الخميس ٢٦', () => {
  const c = cycleFor(D('2026-11-26T09:00'), 27);
  assert.equal(c.start.toDateString(), D('2026-11-26T00:00').toDateString());
  assert.equal(c.end.toDateString(), D('2026-12-27T00:00').toDateString()); // ٢٧ ديسمبر أحد
  assert.equal(c.days, 31); assert.equal(c.key, '2026-11');
  assert.equal(cycleFor(D('2026-11-25T22:00'), 27).key, '2026-10');
});
t('الويكند: ٢٧ فبراير ٢٠٢٧ سبت ← الراتب الأحد ٢٨', () => {
  const c = cycleFor(D('2027-02-27T12:00'), 27);
  assert.equal(c.key, '2027-01'); // السبت ٢٧ لسا من دورة يناير
  const f = cycleFor(D('2027-02-28T09:00'), 27);
  assert.equal(f.key, '2027-02'); assert.equal(f.start.getDate(), 28);
});
t('الدورة: راتب ٣١ في فبراير ← آخر يوم بالشهر', () => {
  const c = cycleFor(D('2027-03-05T10:00'), 31);
  assert.equal(c.start.toDateString(), D('2027-02-28T00:00').toDateString());
  assert.equal(c.end.toDateString(), D('2027-03-31T00:00').toDateString());
});
t('الدورة السابقة', () => {
  assert.equal(cycleFor(D('2026-11-23'), 27, -1).start.toDateString(), D('2026-09-27T00:00').toDateString()); // ٢٧ سبتمبر أحد
  assert.equal(cycleFor(D('2026-12-20'), 27, -1).key, '2026-10');
});

const base = (extra = {}) => ({
  settings: { rates: { USD: 3.75 }, budget: { salary: 10000, payday: 27, savings: 1000, monthlyBudget: 1000, rollover: true, ...extra } },
  commitments: [{ id: 'c1', name: 'إيجار', amount: 2700, day: 1, kind: 'rent' }],
  bucketRules: {},
});
// الدورة ٢٧ أكتوبر – ٢٥ نوفمبر = ٣٠ يوم ← (10000-2700-1000)/30 (ما فيه ميزانية مشتريات شهرية)
t('الحد اليومي يتكيّف مع الصرف، والفاتورة الشهرية تنزّل حد باقي الأيام', () => {
  const st = base();
  const txs = [
    { type: 'purchase', amount: 100, date: '2026-10-27T12:00:00', merchant: 'KUDU', category: 'restaurants' }, // يوم ١: وفّر ٢٠٠
    { type: 'purchase', amount: 300, date: '2026-10-28T12:00:00', merchant: 'IKEA', category: 'shopping', bucket: 'monthly' }, // شهري
    { type: 'purchase', amount: 50, date: '2026-10-29T12:00:00', merchant: 'KUDU', category: 'restaurants' },
  ];
  const r = today(st, txs, D('2026-10-29T18:00'));
  assert.equal(r.plan.days, 30);
  assert.ok(Math.abs(r.plan.daily - 9000 / 30) < 0.01, 'الأساس ثابت');
  // يوم٠: 9000/30=300، باقي 200 (يترحّل) ← المجمّع 8900 | يوم١: 8900/29 | صرف شهري ٣٠٠ ← 8600 | يوم٢: 8600/28 (الإيجار ما انسدّد فما ينخصم)
  assert.ok(Math.abs(r.limit - 8600 / 28) < 0.01, 'limit ' + r.limit);
  assert.ok(Math.abs(r.remainingToday - (8600 / 28 - 50)) < 0.01);
  assert.equal(r.monthlySpent, 300);
});
t('بدون ترحيل', () => {
  const r = today(base({ rollover: false }), [{ type: 'purchase', amount: 10, date: '2026-10-27T12:00:00', merchant: 'X' }], D('2026-10-29T18:00'));
  assert.equal(r.carry, 0);
});
t('حد يومي يدوي', () => {
  assert.equal(today(base({ dailyOverride: 150 }), [], D('2026-11-01')).plan.daily, 150);
});
t('مستبعد وإيداع ما ينحسبون', () => {
  const r = today(base(), [
    { type: 'transfer', amount: 500, excluded: true, date: '2026-11-01T10:00:00' },
    { type: 'income', amount: 9000, date: '2026-11-01T10:00:00' },
  ], D('2026-11-01T12:00'));
  assert.equal(r.total, 0);
});
t('سداد تابي يطابق الالتزام', () => {
  const st = base(); st.commitments.push({ id: 'c2', name: 'جوال', amount: 400, kind: 'installment', keyword: 'tabby', total: 4, startDate: '2026-10-05', day: 5 });
  assert.equal(bucketOf({ type: 'purchase', merchant: 'Tabby' }, st), 'commitment');
  assert.equal(bucketOf({ type: 'purchase', merchant: 'KUDU' }, st), 'daily');
});
t('قاعدة نوع الصرف لتاجر', () => {
  const st = base(); st.bucketRules = { ikea: 'monthly' };
  assert.equal(bucketOf({ type: 'purchase', merchant: 'IKEA Riyadh' }, st), 'monthly');
});
t('حالة الأقساط', () => {
  const s = commitmentStatus({ kind: 'installment', amount: 250, total: 4, startDate: '2026-09-10' }, D('2026-11-23'));
  assert.equal(s.paid, 3); assert.equal(s.remaining, 1); assert.equal(s.remainingAmount, 250);
  assert.equal(s.next.getDate(), 10); assert.equal(s.next.getMonth(), 11);
  const done = commitmentStatus({ kind: 'loan', amount: 1000, total: 2, startDate: '2026-01-01' }, D('2026-11-23'));
  assert.equal(done.active, false);
});
t('تقرير الدورة: أكثر يوم وتاجر وبطاقة', () => {
  const range = cycleFor(D('2026-11-23'), 27);
  const txs = [
    { type: 'purchase', amount: 20, date: '2026-11-01T09:00:00', merchant: 'Barns 12', category: 'restaurants', bank: 'الإنماء', card: '4188' },
    { type: 'purchase', amount: 25, date: '2026-11-03T09:00:00', merchant: 'BARNS', category: 'restaurants', bank: 'الإنماء', card: '4188' },
    { type: 'purchase', amount: 300, date: '2026-11-05T20:00:00', merchant: 'Panda', category: 'groceries', bank: 'الراجحي', card: '6196' },
  ];
  const r = cycleReport(base(), txs, range, 170);
  assert.equal(r.total, 345);
  assert.equal(r.topDay.date.getDate(), 5);
  assert.equal(r.merchants.find((m) => m.key === 'barns').count, 2);
  assert.equal(r.byCard[0].label, 'الراجحي •6196');
  assert.equal(r.daysOver, 1);
});
t('العادات تطلع جمل', () => {
  const txs = [];
  for (let i = 0; i < 40; i++) txs.push({ type: 'purchase', amount: 18, date: new Date(D('2026-11-23') - i * 2 * 864e5).toISOString(), merchant: 'BARNS', category: 'restaurants' });
  const h = habits(base(), txs, D('2026-11-23'), { restaurants: { name: 'مطاعم', icon: '🍔' } });
  assert.ok(h.length >= 1); assert.ok(h.some((x) => x.text.includes('BARNS')));
});
// بصمة رسائل الالتزامات
const P = (t, sender = 'alinma') => ({ ...parseSMS(t, { sender }), id: Math.random() });
t('بصمة الإيجار من المستفيد (حوالة)', () => {
  const nov = P('حوالة محلية صادرة\nمن: **2000\nإلى: SA03 8000 0000 6080 1016 7519\nالمستفيد: أبو فهد العقارية\nمبلغ: SAR 2,500\nفي: 01-11-2026 09:12');
  const rent = { id: 'r', name: 'إيجار', signature: commitmentSignature(nov) };
  assert.equal(extractTarget(nov.raw), '7519');
  const dec = P('حوالة محلية صادرة\nمن: **2000\nإلى: SA03 8000 0000 6080 1016 7519\nالمستفيد: أبو فهد العقارية\nمبلغ: SAR 2,500\nفي: 01-12-2026 10:40');
  assert.equal(matchCommitment(dec, [rent])?.id, 'r');
  const other = P('حوالة محلية صادرة\nمن: **2000\nإلى: SA44 2000 0001 2345 6789 1111\nمبلغ: SAR 2,500');
  assert.equal(matchCommitment(other, [rent]), null);
});
t('بصمة القسط من اسم التاجر', () => {
  const nov = P('شراء إنترنت بـSR 250\nعبر6196;فيزا\nلـTABBY\nرصيد:100 SR', 'AlRajhiBank');
  const c = { id: 't', name: 'قسط الجوال', signature: commitmentSignature(nov) };
  const dec = P('شراء إنترنت بـSR 250\nعبر6196;فيزا\nلـTabby\nرصيد:50 SR', 'AlRajhiBank');
  assert.equal(matchCommitment(dec, [c])?.id, 't');
  assert.equal(matchCommitment(P('شراء إنترنت بـSR 250\nعبر6196;فيزا\nلـNOON', 'AlRajhiBank'), [c]), null);
});
t('بصمة القرض من المبلغ والبنك', () => {
  const nov = P('خصم قسط تمويل\nمبلغ: SAR 1,830.50\nمن حساب: **2000\nفي: 27-11-2026');
  const c = { id: 'l', name: 'قرض', signature: commitmentSignature(nov) };
  assert.equal(matchCommitment(P('خصم قسط تمويل\nمبلغ: SAR 1,830.50\nمن حساب: **2000\nفي: 27-12-2026'), [c])?.id, 'l');
  assert.equal(matchCommitment(P('خصم قسط تمويل\nمبلغ: SAR 900\nمن حساب: **2000'), [c]), null);
  assert.equal(matchCommitment(P('خصم قسط تمويل\nمبلغ: SAR 1,830.50', 'AlRajhiBank'), [c]), null);
});
// الاستثمار
const invs = [
  { id: 'a', name: 'العالية', amount: 1600, overrides: { '2026-11': 1200, '2026-12': 1200 } },
  { id: 'b', name: 'المغامرة', amount: 1300, overrides: { '2026-11': 900, '2026-12': 900 } },
  { id: 'o', name: 'أوبشن', amount: 0, variable: true },
];
t('اسم الدورة بشهر نزول الراتب', () => {
  assert.equal(cycleKey(cycleFor(D('2026-11-23'), 27)), '2026-10');
  assert.equal(cycleKey(cycleFor(D('2026-11-26T09:00'), 27)), '2026-11');
  assert.equal(cycleKey(cycleFor(D('2026-12-20'), 27)), '2026-11');
  assert.equal(cycleKey(cycleFor(D('2026-12-28'), 27)), '2026-12');
  assert.equal(cycleKey(cycleFor(D('2027-01-27'), 27)), '2027-01');
});
t('المبالغ المؤقتة لنوفمبر وديسمبر ثم ترجع', () => {
  assert.equal(investmentsPlanned(invs, '2026-11'), 2100);
  assert.equal(investmentsPlanned(invs, '2026-12'), 2100);
  assert.equal(investmentsPlanned(invs, '2027-01'), 2900);
});
t('الاستثمار ينخصم قبل الحد اليومي، والتحويلات ما تنحسب صرف', () => {
  const st = base({ savings: 0, monthlyBudget: 0 }); st.investments = invs;
  const txs = [{ type: 'transfer', amount: 1200, investmentId: 'a', date: '2026-11-28T10:00:00' }];
  const r = today(st, txs, D('2026-11-29T12:00'));
  assert.equal(r.plan.investmentsPlanned, 2100);
  assert.equal(r.plan.investments, 1200); // ينخصم بس اللي تحوّل فعلاً
  assert.equal(r.plan.days, 31);
  assert.ok(Math.abs(r.plan.daily - (10000 - 1200) / 31) < 0.01, 'الحد بعد خصم المحوَّل فعلاً');
  assert.equal(today(st, [], D('2027-01-28T12:00')).plan.investmentsPlanned, 2900);
  assert.equal(today(st, [], D('2027-01-28T12:00')).plan.investments, 0);
  assert.equal(r.total, 0);
});
t('تحويل الأوبشن ينقص الحد اليومي', () => {
  const st = base({ savings: 0, monthlyBudget: 0 }); st.investments = invs;
  const r = today(st, [{ type: 'transfer', amount: 620, investmentId: 'o', date: '2026-11-28T10:00:00' }], D('2026-11-29T12:00'));
  assert.equal(r.plan.unplanned, 620);
  assert.ok(Math.abs(r.plan.daily - (10000 - 620) / 31) < 0.01);
  assert.equal(r.total, 0);
});
t('قبل بداية الحسبة: انتظار، والعمليات القديمة ما تنحسب', () => {
  const st = base({ startDate: '2026-11-26' });
  const r0 = today(st, [], D('2026-11-23T12:00'));
  assert.equal(r0.pending, true); assert.equal(r0.daysToStart, 3);
  const r = today(st, [
    { type: 'purchase', amount: 999, date: '2026-11-20T10:00:00', merchant: 'OLD' },
    { type: 'purchase', amount: 50, date: '2026-11-26T10:00:00', merchant: 'NEW' },
  ], D('2026-11-26T12:00'));
  assert.equal(r.total, 50);
});
console.log(`\n${pass}/${pass + fail} نجحت`);
if (fail) process.exit(1);

t('الالتزام والمحفظة ينخصمون من الحد لما تأكّد السداد', () => {
  const st = base({ savings: 0 }); st.investments = invs; st.commitments = [{ id: 'k', kind: 'other', name: 'ماما', amount: 2000, day: 1, paid: {} }];
  const key = '2026-11';
  const r0 = today(st, [], D('2026-11-29T12:00'));
  assert.equal(r0.plan.commitments, 0);
  assert.ok(Math.abs(r0.plan.daily - 10000 / 31) < 0.01, 'الحد من البداية بدون خصم');
  st.commitments[0].paid[key] = true; st.investments[0].done = { [key]: true };
  const r1 = today(st, [], D('2026-11-29T12:00')), p = r1.plan;
  assert.equal(p.commitments, 2000); assert.equal(p.investments, 1200);
  assert.ok(Math.abs(p.daily - (10000 - 2000 - 1200) / 31) < 0.01, 'الحد يتغيّر مع التأكيد');
  assert.ok(Math.abs((r0.dailyLeft - r1.dailyLeft) - (2000 + 1200)) < 0.01, 'والمتبقي ينقص');
});

t('المتبقي من الشهر: الفواتير من ميزانية الشهر تنقص المتبقي، والحد اليومي ما يتغير', () => {
  const st = base();
  const r = today(st, [{ type: 'bill', amount: 300, date: '2026-10-28T12:00:00', merchant: 'AMAZON' }], D('2026-10-29T18:00'));
  assert.equal(r.monthlySpent, 300);
  assert.ok(Math.abs(r.plan.daily - 9000 / 30) < 0.01);
  assert.ok(Math.abs(r.monthRemaining - (10000 - 1000 - 300)) < 0.01, 'monthRemaining ' + r.monthRemaining);
});
t('متبقي الدورة ينقص بفاتورة من ميزانية الشهر، والحد اليومي ثابت', () => {
  const st = base({ savings: 0 });
  const a = today(st, [], D('2026-10-29T18:00'));
  const b = today(st, [{ type: 'bill', amount: 16.14, date: '2026-10-28T12:00:00', merchant: 'AMAZON' }], D('2026-10-29T18:00'));
  assert.ok(Math.abs(a.dailyLeft - b.dailyLeft - 16.14) < 0.01);
  assert.equal(a.plan.daily, b.plan.daily);
});
t('دفعة تابي المربوطة بالتزام وهي «شهري» ما تنحسب مرتين', () => {
  const st = base({ savings: 0 }); st.commitments = [{ id: 'tb', kind: 'installment', name: 'Tabby', amount: 128.75, day: 26, total: 1, startDate: '2026-10-28', keyword: 'tabby', provider: 'تابي' }];
  const tx = { id: 'x', type: 'purchase', amount: 128.75, date: '2026-10-28T11:00:00', merchant: 'Tabby', commitmentId: 'tb', bucket: 'monthly' };
  const r = today(st, [tx], D('2026-10-29T18:00'));
  assert.equal(r.monthlySpent, 0);
  assert.ok(Math.abs(r.plan.commitments - 128.75) < 0.01);
  assert.ok(Math.abs(r.dailyLeft - r.plan.daily * r.plan.days) < 0.01, 'dailyLeft ' + r.dailyLeft);
});
t('التزام «من الشهر بس» ينقص المتبقي بدون ما يلمس الحد اليومي', () => {
  const st = base({ savings: 0 }); st.commitments = [{ id: 'm', kind: 'installment', name: 'تمارا', amount: 159.54, day: 28, total: 4, startDate: '2026-10-28', manualPaid: 1, monthlyOnly: true, paid: { '2026-10': true } }];
  const r = today(st, [], D('2026-10-29T18:00'));
  assert.equal(r.plan.commitmentsMonthly, 159.54); assert.equal(r.plan.commitments, 0);
  assert.ok(Math.abs(r.plan.daily - 10000 / 30) < 0.01, 'daily');
  assert.ok(Math.abs(r.dailyLeft - (r.plan.daily * 30 - 159.54)) < 0.01);
  assert.ok(Math.abs(r.monthRemaining - (10000 - 159.54)) < 0.01);
});
t('ترحيل اختياري: يسأل عن فائض أمس، ولو رفضت يرجع الحد الطبيعي', () => {
  const st = base({ savings: 0 });
  const d = D('2026-10-28T10:00');
  const a = today(st, [{ type: 'purchase', amount: 100, date: '2026-10-27T12:00:00', merchant: 'X' }], d);
  assert.ok(a.pendingCarry > 0, 'pending ' + a.pendingCarry); assert.ok(a.carry > 0);
  st.settings.budget.carry = { [a.todayKey]: false };
  const b = today(st, [{ type: 'purchase', amount: 100, date: '2026-10-27T12:00:00', merchant: 'X' }], d);
  assert.equal(b.carry, 0); assert.equal(b.pendingCarry, 0);
  st.settings.budget.carry = { [a.todayKey]: true };
  assert.ok(today(st, [{ type: 'purchase', amount: 100, date: '2026-10-27T12:00:00', merchant: 'X' }], d).carry > 0);
});
t('الحد ينزل لما تعلّم سداد التزام أو استثمار، أو تصرف من ميزانية الشهر', () => {
  const st = base({ savings: 0 });
  const d = D('2026-10-29T18:00');
  const a = today(st, [], d).limit;
  st.commitments.push({ id: 'n', kind: 'other', name: 'جديد', amount: 600, day: 5, paid: {} });
  assert.ok(Math.abs(today(st, [], d).limit - a) < 0.01, 'التزام جديد بدون تعليم ما يغيّر');
  st.commitments[1].paid['2026-10'] = true;
  const b = today(st, [], d).limit; assert.ok(b < a, 'بعد تعليم السداد');
  const c = today(st, [{ type: 'purchase', amount: 900, date: '2026-10-28T12:00:00', merchant: 'IKEA', bucket: 'monthly' }], d).limit; assert.ok(c < b, 'تسوق من الشهر');
  st.investments = [{ id: 'x', name: 'زيادة', amount: 500, overrides: {}, done: { '2026-10': true } }];
  assert.ok(today(st, [], d).limit < b, 'استثمار معلّم');
});
