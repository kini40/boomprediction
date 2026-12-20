export const CATEGORY_SHORT = {
  'Tactical Analysis': 'Tactical',
  'AI Model Insights': 'AI Model',
  'Match Preview': 'Preview',
  'League Roundup': 'Roundup',
} as const;
export const CATEGORIES = Object.keys(CATEGORY_SHORT) as [keyof typeof CATEGORY_SHORT, ...(keyof typeof CATEGORY_SHORT)[]];
