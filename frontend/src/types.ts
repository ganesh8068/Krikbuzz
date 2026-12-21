export interface Ball {
  seq: number;
  round: number;
  innings: number;
  over: number;
  ball: number;
  kind: string | number;
  score: number;
  overs: string;
  wickets: number;
  wicket: boolean;
  runRate: string;
  overRuns: number;
  end: boolean;
  highlights?: string[];
  bowler: string;
  batter: string;
  commentary: string;
}
export interface Side {
  team: string;
  runs: number;
  legal: number;
  wickets: number;
  strike: number;
  extras: number;
  bat: {
    name: string;
    r: number;
    b: number;
    four: number;
    six: number;
    out: boolean;
  }[];
}
export interface Match {
  seq: number;
  round: number;
  innings: number;
  done: boolean;
  sides: Side[];
  balls: Ball[];
  next: { round: number; innings: number; over: number } | null;
  pick: string | null;
}
export interface Session {
  token: string;
  user: { id: string; name: string };
}
export interface Message {
  id: string;
  name: string;
  text: string;
}
export interface Rank {
  id: string;
  rank: number;
  name: string;
  points: number;
}
export interface Recap {
  count: number;
  headline: string;
  summary: string;
  score: string;
  ai: boolean;
}
