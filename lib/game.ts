/** Pure game rules shared by the browser and the server. No I/O here. */
export const START_CASH = 10_000;
/** Bumped when the starting economy changes; older accounts restart once on their next visit. */
export const ECON_VERSION = 2;
/** Attendance reward by day of a 7-day streak, 10,000 P in total. Missing a day restarts at day 1; after day 7 the cycle restarts. */
export const ATTEND_REWARDS = [500, 1_000, 1_000, 1_500, 1_500, 2_000, 2_500] as const;
export const ATTEND_WEEK_TOTAL = ATTEND_REWARDS.reduce((a, b) => a + b, 0);
export const PRICE_PER_SCORE = 100;
/** Shares gifted to the first player who requested a meme, when it gets listed. */
export const DISCOVERY_SHARES = 3;
export const MAX_TRADES_KEPT = 200;
export const CATEGORIES = ['유행어', '챌린지', '짤·영상', '캐릭터', 'AI', '화법', '트렌드', '패러디'] as const;

/** Market updates per day (KST): around 09:00, 15:00 and 21:00. Slot n covers [SLOT_HOURS[n], next). */
export const SLOT_HOURS = [0, 14, 20] as const;
export const slotOf = (now = Date.now()) => { const h = new Date(now + 9 * 3600e3).getUTCHours(); return h >= SLOT_HOURS[2] ? 2 : h >= SLOT_HOURS[1] ? 1 : 0; };
/** Key of one market update, e.g. 2026-11-04#1. Compares as a string after the plain day. */
export const slotKey = (now = Date.now()) => `${koreaDay(now)}#${slotOf(now)}`;
/** Bonus for guessing the week's top-rising meme; paid at the start of the next week. */
export const PICK_BONUS = 3_000;
/** Picks can be made or changed until Wednesday 24:00 KST. */
export const PICK_OPEN_DAYS = 3;

export type Source = { t: string; u: string };
export type PricePoint = { d: string; p: number };
export type Meme = {
  id: string; name: string; emoji: string; category: string; desc: string; keywords: string[];
  score: number; price: number; prev: number; history: PricePoint[]; why: string; sources: Source[];
  status: 'listed' | 'delisted'; listedAt: string; misses: number;
};
export type Holding = { q: number; cost: number };
export type Trade = { id: string; m: string; s: 'buy' | 'sell' | 'gift'; q: number; p: number; t: number; r: number };
export type Account = {
  cash: number; holdings: Record<string, Holding>; trades: Trade[];
  rewardDay: string; claimed: string[]; rewardTotal: number;
  econ?: number; attendDay?: string; streak?: number;
  /** Monday (KST) of the competition week this account belongs to. */
  week?: string;
  /** Opted into the ranking with the 랭킹 등록 button. Kept across weeks. Missing on older accounts: those that traded count as registered. */
  ranked?: boolean;
  lastWeek?: WeekScore;
  /** This week's guess for the meme that rises most (주간 픽 미니게임). */
  pick?: { week: string; memeId: string; at: number };
  /** Outcome of last week's guess, settled on the weekly restart. */
  pickResult?: PickResult;
};
export type PickResult = { week: string; memeId: string; winners: string[]; hit: boolean; bonus: number };
export type WeekScore = { week: string; total: number; pnl: number; traded: boolean; ranked?: boolean };
export type ListingRequest = { id: string; name: string; status: 'pending' | 'listed' | 'rejected'; note: string; createdAt: string; mine?: boolean };

export const freshAccount = (now = Date.now()): Account => ({ cash: START_CASH, holdings: {}, trades: [], rewardDay: '', claimed: [], rewardTotal: 0, econ: ECON_VERSION, attendDay: '', streak: 0, week: weekOf(now), ranked: false });
/** Whether the account shows on the ranking. Ranked by total assets — holding without trading is a strategy too. */
export const isRanked = (a: Pick<Account, 'ranked' | 'trades'>) => a.ranked ?? a.trades.length > 0;
export const needsRestart = (a: Pick<Account, 'econ'>) => (a.econ ?? 1) < ECON_VERSION;
export const priceFor = (score: number) => Math.max(1, Math.round(score * PRICE_PER_SCORE));
export const changeOf = (m: Pick<Meme, 'price' | 'prev'>) => (m.prev ? ((m.price - m.prev) / m.prev) * 100 : 0);
export const koreaDay = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
const KST = 9 * 3600e3, DAY = 86400e3;
/** Monday 00:00 KST that starts the competition week containing `now`, as a timestamp. */
export const weekStartAt = (now = Date.now()) => { const k = now + KST, dow = (new Date(k).getUTCDay() + 6) % 7; return Math.floor(k / DAY) * DAY - dow * DAY - KST; };
/** The week's Monday as YYYY-MM-DD (KST). */
export const weekOf = (now = Date.now()) => koreaDay(weekStartAt(now));
/** When this week's ranking closes: next Monday 00:00 KST. */
export const weekEndsAt = (now = Date.now()) => weekStartAt(now) + 7 * DAY;
export const prevWeekOf = (now = Date.now()) => weekOf(weekStartAt(now) - DAY);
export const norm = (s: string) => String(s || '').normalize('NFC').toLowerCase().replace(/[\s'"‘’“”·.,!?~\-_()]/g, '');

export class GameError extends Error {}

export function valuate(account: Account, memes: Pick<Meme, 'id' | 'price'>[]) {
  let value = 0;
  for (const [id, h] of Object.entries(account.holdings)) {
    const m = memes.find((x) => x.id === id);
    if (m) value += h.q * m.price;
  }
  const total = account.cash + value;
  return { value, total, pnl: total - START_CASH - (account.rewardTotal || 0) };
}

export function applyTrade(account: Account, meme: Pick<Meme, 'id' | 'price' | 'status'>, side: 'buy' | 'sell', q: number, id: string, now = Date.now()): { account: Account; realized: number } {
  if (!Number.isSafeInteger(q) || q < 1 || q > 1_000_000) throw new GameError('수량은 1 이상 정수로 입력해 주세요.');
  if (account.trades.some((t) => t.id === id)) return { account, realized: 0 };
  const next = structuredClone(account);
  const h = next.holdings[meme.id] ?? { q: 0, cost: 0 };
  const total = q * meme.price;
  let realized = 0;
  if (side === 'buy') {
    if (meme.status !== 'listed') throw new GameError('상장폐지된 밈은 살 수 없어요.');
    if (total > next.cash) throw new GameError(`포인트가 부족해요. 최대 ${Math.floor(next.cash / meme.price).toLocaleString('ko-KR')}개까지 살 수 있어요.`);
    next.cash -= total;
    next.holdings[meme.id] = { q: h.q + q, cost: h.cost + total };
  } else {
    if (q > h.q) throw new GameError(`보유 수량(${h.q.toLocaleString('ko-KR')}개)보다 많이 팔 수 없어요.`);
    const basis = q === h.q ? h.cost : Math.round((h.cost * q) / h.q);
    realized = total - basis;
    next.cash += total;
    if (q === h.q) delete next.holdings[meme.id];
    else next.holdings[meme.id] = { q: h.q - q, cost: h.cost - basis };
  }
  next.trades = [{ id, m: meme.id, s: side, q, p: meme.price, t: now, r: realized }, ...next.trades].slice(0, MAX_TRADES_KEPT);
  return { account: next, realized };
}

/** Find a listed meme by what a player typed: exact name/keyword first, then partial (2+ chars). */
export function findMeme<T extends Pick<Meme, 'name' | 'keywords' | 'status'>>(memes: T[], query: string): T | undefined {
  const q = norm(query);
  if (!q) return undefined;
  const live = memes.filter((m) => m.status === 'listed');
  const names = (m: T) => [m.name, ...(m.keywords || [])].map(norm);
  return live.find((m) => names(m).includes(q)) ?? (q.length >= 2 ? live.find((m) => names(m).some((n) => n.includes(q))) : undefined);
}

/** First finder of a new meme gets DISCOVERY_SHARES shares at the listing price. Counted as a reward, so it is not investment profit. */
export function applyDiscoveryGift(account: Account, meme: Pick<Meme, 'id' | 'price'>, giftId: string, now = Date.now()) {
  if (account.trades.some((t) => t.id === giftId)) return { account, duplicate: true };
  const next = structuredClone(account);
  const value = DISCOVERY_SHARES * meme.price;
  const h = next.holdings[meme.id] ?? { q: 0, cost: 0 };
  next.holdings[meme.id] = { q: h.q + DISCOVERY_SHARES, cost: h.cost + value };
  next.rewardTotal = (next.rewardTotal || 0) + value;
  next.trades = [{ id: giftId, m: meme.id, s: 'gift' as const, q: DISCOVERY_SHARES, p: meme.price, t: now, r: 0 }, ...next.trades].slice(0, MAX_TRADES_KEPT);
  return { account: next, duplicate: false };
}

/** Where the player stands in the 7-day attendance cycle today. `day` is today's (or the next claim's) day number 1..7. */
export function attendance(account: Pick<Account, 'attendDay' | 'streak'>, now = Date.now()) {
  const today = koreaDay(now), yesterday = koreaDay(now - 86400e3);
  const streak = account.streak ?? 0, last = account.attendDay ?? '';
  if (last === today) return { claimedToday: true, day: streak, amount: ATTEND_REWARDS[streak - 1] ?? 0 };
  const day = last === yesterday ? (streak % ATTEND_REWARDS.length) + 1 : 1;
  return { claimedToday: false, day, amount: ATTEND_REWARDS[day - 1] };
}

export function applyAttendance(account: Account, now = Date.now()) {
  const a = attendance(account, now);
  if (a.claimedToday) return { account, amount: 0, day: a.day, duplicate: true };
  const next = structuredClone(account);
  next.attendDay = koreaDay(now);
  next.streak = a.day;
  next.cash += a.amount;
  next.rewardTotal = (next.rewardTotal || 0) + a.amount;
  return { account: next, amount: a.amount, day: a.day, duplicate: false };
}

/**
 * Every Monday 00:00 KST everyone restarts at START_CASH; the attendance streak carries over.
 * Old-economy accounts restart too. Accounts without a week stamp belong to the current week.
 */
export const pickClosesAt = (now = Date.now()) => weekStartAt(now) + PICK_OPEN_DAYS * 86400e3;
const addDay = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

/**
 * How much each meme rose in the week starting `week` (Monday, YYYY-MM-DD).
 * Start = last price before Monday (Sunday close), or the first price of the week for memes listed mid-week.
 * End = last price up to Sunday; for the running week that is today's price.
 */
export function weeklyGains(memes: (Pick<Meme, 'id' | 'price'> & { history?: PricePoint[] })[], week: string) {
  const end = addDay(week, 6);
  return memes.flatMap((m) => {
    const h = m.history ?? [];
    const before = h.filter((p) => p.d < week).at(-1), inWeek = h.filter((p) => p.d >= week && p.d <= end);
    const start = before ?? inWeek[0], last = inWeek.at(-1);
    if (!start || !last || !start.p) return [];
    return [{ id: m.id, start: start.p, end: last.p, pct: ((last.p - start.p) / start.p) * 100 }];
  }).sort((a, b) => b.pct - a.pct);
}
/** Meme ids that rose the most in `week` (ties all win). Empty when nothing rose. */
export function weeklyWinners(memes: (Pick<Meme, 'id' | 'price'> & { history?: PricePoint[] })[], week: string) {
  const g = weeklyGains(memes, week), top = g[0];
  if (!top || top.pct <= 0) return [];
  return g.filter((x) => Math.abs(x.pct - top.pct) < 1e-9).map((x) => x.id);
}
export function applyPick(account: Account, meme: Pick<Meme, 'id' | 'status'>, now = Date.now()) {
  if (now >= pickClosesAt(now)) throw new GameError('이번 주 픽은 수요일 밤 12시에 마감됐어요. 다음 주 월요일에 다시 열려요.');
  if (meme.status !== 'listed') throw new GameError('상장된 밈만 고를 수 있어요.');
  return { ...structuredClone(account), pick: { week: weekOf(now), memeId: meme.id, at: now } };
}

export function rollover(account: Account, memes: (Pick<Meme, 'id' | 'price'> & { history?: PricePoint[] })[], now = Date.now()): { account: Account; reason: 'econ' | 'week' | null } {
  const week = weekOf(now);
  if (needsRestart(account)) return { account: freshAccount(now), reason: 'econ' };
  if (!account.week) return { account: { ...structuredClone(account), week }, reason: null };
  if (account.week === week) return { account, reason: null };
  const { total, pnl } = valuate(account, memes);
  const next = freshAccount(now);
  next.attendDay = account.attendDay ?? ''; next.streak = account.streak ?? 0; next.ranked = isRanked(account);
  next.lastWeek = { week: account.week, total, pnl, traded: account.trades.length > 0, ranked: isRanked(account) };
  if (account.pick?.week === account.week) {
    const winners = weeklyWinners(memes, account.week), hit = winners.includes(account.pick.memeId), bonus = hit ? PICK_BONUS : 0;
    next.pickResult = { week: account.week, memeId: account.pick.memeId, winners, hit, bonus };
    if (bonus) { next.cash += bonus; next.rewardTotal = bonus; }
  }
  return { account: next, reason: 'week' };
}
