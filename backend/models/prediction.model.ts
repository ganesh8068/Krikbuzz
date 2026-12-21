import { db } from "../config/database.js";
export const picks = db.collection<{
  uid: string;
  name: string;
  round: number;
  innings: number;
  over: number;
  bucket: string;
  points: number | null;
}>("predictions");
export async function board() {
  const rows = await picks
    .aggregate([
      {
        $group: {
          _id: "$uid",
          name: { $first: "$name" },
          points: { $sum: "$points" },
          played: { $sum: { $cond: [{ $ne: ["$points", null] }, 1, 0] } },
        },
      },
      { $sort: { points: -1, played: 1, _id: 1 } },
      { $limit: 100 },
    ])
    .toArray();
  return rows.map(({ _id, ...r }, i) => ({ ...r, id: _id, rank: i + 1 }));
}
