import { z } from "zod";

export const knowledgeCategories = {
  nutrition: "Dinh dưỡng",
  training: "Gym & Tập luyện",
} as const;
export type KnowledgeCategory = keyof typeof knowledgeCategories;
export type KnowledgeStatus = "DRAFT" | "PUBLISHED";

export type KnowledgeImage = { id: string; name: string; position: number };
export type KnowledgeSummary = {
  id: string;
  articleCode: string;
  category: KnowledgeCategory;
  title: string;
  excerpt: string;
  tags: string[];
  featured: boolean;
  status: KnowledgeStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  cover: KnowledgeImage | null;
  revision: number;
};
export type KnowledgeArticle = KnowledgeSummary & {
  content: string;
  sources: string;
  images: KnowledgeImage[];
};
export const knowledgeCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z0-9][A-Z0-9_-]{0,39}$/,
    "Mã gồm 1–40 ký tự A–Z, 0–9, dấu - hoặc _.",
  );
export const knowledgeCategory = z.enum(["nutrition", "training"]);
export const articleFields = z.object({
  articleCode: knowledgeCode,
  category: knowledgeCategory,
  title: z.string().trim().max(220),
  excerpt: z.string().trim().max(600).default(""),
  tags: z.array(z.string().trim().min(1).max(45)).max(15).default([]),
  content: z.string().max(50000).default(""),
  sources: z.string().max(10000).default(""),
  featured: z.boolean().default(false),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  coverId: z.uuid().nullable().default(null),
  imageIds: z.array(z.uuid()).max(20).default([]),
});
export type ArticleInput = z.output<typeof articleFields>;

export const knowledgeMaxImageBytes = 2 * 1024 * 1024;
export const knowledgeMaxWorkbookBytes = 2 * 1024 * 1024;
export const knowledgeMaxRows = 100;
export const knowledgeMaxImages = 500;
export const knowledgeImagePattern = /\.(jpg|jpeg|png|webp)$/i;
export const knowledgeColumns = [
  "Ma_bai_viet",
  "Chuyen_muc",
  "Heading",
  "Tag",
  "Noi_dung",
] as const;

export type ImportFile = { name: string; size: number; valid?: boolean };
export type ImportReview = {
  errors: string[];
  warnings: string[];
  rows: {
    row: number;
    articleCode: string;
    category: string;
    title: string;
    tags: string[];
    content: string;
    cover: string | null;
    images: string[];
    errors: string[];
  }[];
};

export function knowledgeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .trim();
}

export const knowledgeHref = (code: string) =>
  "/knowledge/" + encodeURIComponent(code.toLowerCase());
export const knowledgeImageHref = (id: string) =>
  "/api/knowledge/images/" + encodeURIComponent(id);
export const splitKnowledgeTags = (value: string) => [
  ...new Set(
    value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
  ),
];

export function hasArticleContent(value: string) {
  return /[\p{L}\p{N}]/u.test(
    value.replace(/<[^>]*>|!\[[^\]]*\]\([^)]*\)/g, ""),
  );
}
