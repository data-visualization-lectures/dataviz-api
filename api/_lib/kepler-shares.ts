import { supabaseAdmin } from "./supabase.js";

// kepler.gl の共有は、プロジェクトの写しを専用のテーブルとバケットに持つ
// （作成は kepler.gl-db の publish-kepler-gl-share）。projects の行を消しても
// 連動しないので、プロジェクトを消す処理からここを呼ぶ。
const SHARE_TABLE = "kepler_gl_shares";
const SHARE_BUCKET = "kepler-gl-shares";

// .in() の値は URL に載るので、長くなりすぎないように分ける。
const CHUNK_SIZE = 100;

/**
 * 指定したプロジェクトの kepler.gl の共有を、公開ファイルごと削除する。
 * 所有者の確認は呼び出し側で済ませておくこと。
 *
 * ファイル、行の順に消す。途中で失敗しても行が残るので、もう一度呼べば続きから消せる。
 */
export async function removeKeplerShares(
  projectIds: string[]
): Promise<{ count: number; error: unknown | null }> {
  let count = 0;

  for (let i = 0; i < projectIds.length; i += CHUNK_SIZE) {
    const { data: shares, error: selectError } = await supabaseAdmin
      .from(SHARE_TABLE)
      .select("id, snapshot_storage_path")
      .in("source_project_id", projectIds.slice(i, i + CHUNK_SIZE));

    if (selectError) return { count, error: selectError };
    if (!shares || shares.length === 0) continue;

    const { error: storageError } = await supabaseAdmin.storage
      .from(SHARE_BUCKET)
      .remove(shares.map((share) => share.snapshot_storage_path));

    if (storageError) return { count, error: storageError };

    const { error: deleteError } = await supabaseAdmin
      .from(SHARE_TABLE)
      .delete()
      .in("id", shares.map((share) => share.id));

    if (deleteError) return { count, error: deleteError };
    count += shares.length;
  }

  return { count, error: null };
}
