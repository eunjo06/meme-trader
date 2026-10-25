/** Pure game rules shared by the browser and the server. No I/O here. */
export const START_CASH = 1_000_000;
export const PRICE_PER_SCORE = 100;
export const REWARD_PER_SCORE = 50;
export const MAX_TRADES_KEPT = 200;
export const CATEGORIES = ['유행어', '챌린지', '짤·영상', '캐릭터', 'AI', '화법', '트렌드', '패러디'] as const;

export type Source = { t: string; u: string };
export type PricePoint = { d: string; p: number };
export type Meme = {
  id: string; name: string; emoji: string; category: string; desc: string; keywords: string[];
  score: number; price: number; prev: number; history: PricePoint[]; why: string; sources: Source[];
  status: 'listed' | 'delisted'; listedAt: string; misses: number;
};
export type Holding = { q: number; cost: number };
export type Trade = { id: string; m: string; s: 'buy' | 'sell'; q: number; p: number; t: number; r: number };
export type Account = {
  cash: number; holdings: Record<string, Holding>; trades: Trade[];
  rewardDay: string; claimed: string[]; rewardTotal: number;
};
export type ListingRequest = { id: string; name: string; status: 'pending' | 'listed' | 'rejected'; note: string; createdAt: string; mine?: boolean };

export const freshAccount = (): Account => ({ cash: START_CASH, holdings: {}, trades: [], rewardDay: '', claimed: [], rewardTotal: 0 });
export const priceFor = (score: number) => Math.max(1, Math.round(score * PRICE_PER_SCORE));
export const changeOf = (m: Pick<Meme, 'price' | 'prev'>) => (m.prev ? ((m.price - m.prev) / m.prev) * 100 : 0);
export const koreaDay = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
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

export function applyReward(account: Account, meme: Pick<Meme, 'id' | 'score'>, now = Date.now()) {
  const day = koreaDay(now);
  const next = structuredClone(account);
  if (next.rewardDay !== day) { next.rewardDay = day; next.claimed = []; }
  if (next.claimed.includes(meme.id)) return { account: next, amount: 0, duplicate: true };
  const amount = Math.round(meme.score * REWARD_PER_SCORE);
  next.claimed.push(meme.id);
  next.cash += amount;
  next.rewardTotal = (next.rewardTotal || 0) + amount;
  return { account: next, amount, duplicate: false };
}
