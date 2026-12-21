export const teams = ["Australia", "India"];
const players = [
  [
    "Travis Head",
    "Mitchell Marsh",
    "Josh Inglis",
    "Glenn Maxwell",
    "Marcus Stoinis",
    "Tim David",
    "Matthew Wade",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood",
  ],
  [
    "Yashasvi Jaiswal",
    "Shubman Gill",
    "Suryakumar Yadav",
    "Tilak Varma",
    "Hardik Pandya",
    "Rinku Singh",
    "Axar Patel",
    "Ravi Bishnoi",
    "Arshdeep Singh",
    "Kuldeep Yadav",
    "Jasprit Bumrah",
  ],
];
export const bucket = (r: number) => (r < 6 ? "0-5" : r <= 10 ? "6-10" : "11+");
export const buckets = ["0-5", "6-10", "11+"];
export const points = (a: string, b: string) =>
  [10, 3, 0][Math.abs(buckets.indexOf(a) - buckets.indexOf(b))];
export const overs = (n: number) => Math.floor(n / 6) + "." + (n % 6);
export const rate = (r: number, n: number) =>
  n ? ((6 * r) / n).toFixed(2) : "0.00";
export function fresh(round = 1) {
  return {
    round,
    innings: 1,
    done: false,
    sides: players.map((names, i) => ({
      team: teams[i],
      runs: 0,
      wickets: 0,
      legal: 0,
      extras: 0,
      current: [] as Kind[],
      last: [] as Kind[],
      strike: 0,
      other: 1,
      bat: names.map((name) => ({
        name,
        r: 0,
        b: 0,
        four: 0,
        six: 0,
        out: false,
      })),
    })),
  };
}
export type Kind = number | "W" | "Nb" | "Wd";
export type Game = ReturnType<typeof fresh>;
export type Ball = ReturnType<typeof deliver> & {
  commentary: string;
  highlights?: string[];
  ai?: boolean;
};
export function deliver(s: Game, seq: number, kind?: Kind) {
  if (s.done) Object.assign(s, fresh(s.round + 1));
  const { round, innings } = s,
    i = innings - 1,
    t = s.sides[i],
    over = 1 + Math.floor(t.legal / 6),
    ball = (t.legal % 6) + 1;
  if (ball === 1 && !t.current?.length) t.current = [];
  const a = t.bat[t.strike],
    bowler = players[1 - i][10 - ((over - 1) % 5)];
  kind ??= (
    [
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      2,
      2,
      2,
      3,
      4,
      4,
      4,
      6,
      6,
      "W",
      "Wd",
      "Nb",
    ] as Kind[]
  )[Math.floor(Math.random() * 25)];
  const legal = kind !== "Wd" && kind !== "Nb",
    wicket = kind === "W",
    runs = legal ? +kind || 0 : 1;
  t.current.push(kind);
  t.runs += runs;
  if (!legal) t.extras++;
  else {
    t.legal++;
    a.b++;
    a.r += runs;
    if (runs === 4) a.four++;
    if (runs === 6) a.six++;
    if (wicket) {
      a.out = true;
      t.wickets++;
      t.strike = t.wickets + 1;
    }
    if (runs % 2) [t.strike, t.other] = [t.other, t.strike];
  }
  const end = legal && ball === 6;
  if (end) [t.strike, t.other] = [t.other, t.strike];
  const finished =
    t.legal === 120 || t.wickets === 10 || !!(i && t.runs > s.sides[0].runs);
  const overRuns = t.current.reduce<number>(
    (sum, k) => sum + (typeof k === "number" ? k : k === "W" ? 0 : 1),
    0,
  );
  const event = {
    type: "ball",
    matchId: "demo",
    seq,
    round,
    innings,
    over,
    ball,
    kind,
    legal,
    wicket,
    runs,
    batter: a.name,
    bowler,
    overRuns,
    end: end || finished,
    finished,
    score: t.runs,
    wickets: t.wickets,
    overs: overs(t.legal),
    runRate: rate(t.runs, t.legal),
    time: Date.now(),
  };
  t.last = t.current.slice();
  if (end) t.current = [];
  if (finished) {
    if (i) s.done = true;
    else s.innings = 2;
  }
  return event;
}
export function next(s: Game) {
  const over = Math.floor(s.sides[s.innings - 1].legal / 6) + 2;
  if (s.done || (over > 20 && s.innings === 2)) return null;
  return {
    round: s.round,
    innings: over > 20 ? 2 : s.innings,
    over: over > 20 ? 1 : over,
  };
}
