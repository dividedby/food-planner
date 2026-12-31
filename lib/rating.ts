export const RATINGS = {
  "not-again": { word: "Not again", hearts: 1 },
  okay: { word: "Okay", hearts: 2 },
  good: { word: "Good", hearts: 3 },
  loved: { word: "Loved it", hearts: 4 },
} as const;

export type Rating = keyof typeof RATINGS;
