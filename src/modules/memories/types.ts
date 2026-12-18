export interface UserInfo {
  id: string;
  username: string;
  email: string | null;
  avatarUrl?: string | null;
  displayName?: string;
  role?: "user" | "admin";
}
export interface MediaAsset {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  url: string;
  thumbnailUrl?: string | null;
  width?: number | null;
  height?: number | null;
}
export interface Memory {
  id: string;
  userId: string;
  title: string;
  content: string | null;
  tags: string[];
  location: string;
  mood: string;
  visibility: "private" | "public";
  pinned: boolean;
  happenedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  user: { username: string; displayName?: string; avatarUrl?: string | null };
  assets: MediaAsset[];
  hasLegacyMedia: boolean;
  engagement?: PublicEngagement;
  commentPage?: PublicComments;
}
export interface PublicEngagement {
  likes: number;
  comments: number;
  liked: boolean;
  saved: boolean;
}
export type PublicReaction = "like" | "save";
export interface PublicComment {
  id: string;
  content: string;
  createdAt: string;
  author: string;
}
export interface PublicComments {
  items: PublicComment[];
  nextCursor: string | null;
}
export interface MemoryInput {
  title: string;
  content: string;
  happenedAt: string;
  location: string;
  mood: string;
  tags: string[];
  visibility: "private" | "public";
  assetIds: string[];
}
export interface MemoryStats {
  total: number;
  photos: number;
  videos: number;
  usedBytes: number;
  quotaBytes: number | null;
}
export interface MemoryList {
  items: Memory[];
  nextCursor: string | null;
  stats: MemoryStats | null;
}

export type StoryScope = "recent" | "month" | "anniversary" | "random";
export interface JournalYear {
  today: string;
  year: number;
  firstYear: number;
  days: Record<string, { count: number; mood: string }>;
  total: number;
  recordedDays: number;
  currentStreak: number;
  streakThrough: string | null;
  month: string;
  monthMood: string;
}
