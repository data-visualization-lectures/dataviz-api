import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase.js";

// 公開共有は、プロジェクトの写しをツールごとのテーブル（とバケット）に持つ。
// projects の行を消しても連動しないので、プロジェクトを消す処理からここを呼ぶ。
// 共有テーブルを足したら、ここと dataviz-app の lib/project-shares.ts の両方に書く。
//
// 含めていないもの:
//   surface_3d_shares … source_project_id が無く、どのプロジェクトの共有か分からない
//   quiz_quizzes      … 消すと閲覧者の回答（quiz_responses）にも影響する
export interface ShareStore {
  table: string;
  /** 共有1件が持つファイル。公開ファイルの無いツールでは省く。 */
  bucket?: string;
  filePaths?: (share: ShareRow) => string[];
}

interface ShareRow {
  id: string;
  source_project_id: string;
}

const ogImage = (share: ShareRow) => [`${share.id}.png`];

export const SHARE_STORES: readonly ShareStore[] = [
  {
    table: "kepler_gl_shares",
    bucket: "kepler-gl-shares",
    // publish-kepler-gl-share が必ずこの名前で保存する。
    filePaths: (share) => [`${share.id}/project.json`],
  },
  { table: "bar_chart_filter_shares", bucket: "bar-chart-filter-og-images", filePaths: ogImage },
  { table: "cytoscape_shares" },
  { table: "distance_cartogram_shares" },
  {
    table: "geo_map_shares",
    bucket: "geo-map-og-images",
    // og_image_path にはプロジェクトの id が入るが、共有の id で保存された画像もある。
    filePaths: (share) => [`${share.id}.png`, `${share.source_project_id}.png`],
  },
  {
    table: "interactive_chart_builder_shares",
    bucket: "interactive-chart-builder-og-images",
    filePaths: ogImage,
  },
  { table: "matrix_table_chart_shares" },
  {
    table: "parallel_coordinates_shares",
    bucket: "parallel-coordinates-og-images",
    filePaths: ogImage,
  },
  { table: "parallels_thematic_maps_shares" },
  { table: "race_chart_builder_shares" },
  { table: "weighted_directed_flow_map_shares" },
];

// .in() の値は URL に載るので、長くなりすぎないように分ける。
const CHUNK_SIZE = 100;

// テーブル名を値で回すので、テーブルごとの生成型は使わない。
const db = supabaseAdmin as unknown as SupabaseClient;

async function removeFromStore(
  store: ShareStore,
  projectIds: string[]
): Promise<unknown | null> {
  const { data, error: selectError } = await db
    .from(store.table)
    .select("id, source_project_id")
    .in("source_project_id", projectIds);

  if (selectError) return selectError;
  const shares = (data ?? []) as ShareRow[];
  if (shares.length === 0) return null;

  if (store.bucket && store.filePaths) {
    const { error: storageError } = await db.storage
      .from(store.bucket)
      .remove(shares.flatMap(store.filePaths));
    if (storageError) return storageError;
  }

  const { error: deleteError } = await db
    .from(store.table)
    .delete()
    .in("id", shares.map((share) => share.id));

  return deleteError;
}

/**
 * 指定したプロジェクトの公開共有を、公開ファイルごと削除する。
 * 所有者の確認は呼び出し側で済ませておくこと。
 *
 * ファイル、行の順に消す。途中で失敗しても行が残るので、もう一度呼べば続きから消せる。
 */
export async function removeProjectShares(
  projectIds: string[]
): Promise<{ error: unknown | null }> {
  for (let i = 0; i < projectIds.length; i += CHUNK_SIZE) {
    const chunk = projectIds.slice(i, i + CHUNK_SIZE);
    const errors = await Promise.all(
      SHARE_STORES.map((store) => removeFromStore(store, chunk))
    );
    const error = errors.find(Boolean);
    if (error) return { error };
  }

  return { error: null };
}
