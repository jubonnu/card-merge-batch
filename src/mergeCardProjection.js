import './bootstrapEnv.js'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { resolveDatabaseUrl } from './resolveDatabaseUrl.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function loadMergeSql() {
  const sqlPath = path.join(__dirname, '..', 'sql', 'merge_card_projection.sql')
  let text = await fs.readFile(sqlPath, 'utf8')
  const lang = process.env.CARDS_LANGUAGE_FILTER?.trim()
  if (lang) {
    text = text.replace('__LANGUAGE_FILTER__', ' AND c.language = $1')
  } else {
    text = text.replace('__LANGUAGE_FILTER__', '')
  }
  return { text: `${text.trim()};`, languageFilter: lang ?? null }
}

function formatDurationMs(ms) {
  if (ms < 1000) return `${ms.toFixed(0)}ms`
  return `${(ms / 1000).toFixed(2)}s`
}

async function main() {
  const startedAt = Date.now()
  const dbUrl = resolveDatabaseUrl()

  console.log(
    `[merge] 開始: ${new Date(startedAt).toISOString()} 接続=${maskUrl(dbUrl)}`
  )

  const { text: insertSql, languageFilter } = await loadMergeSql()
  if (languageFilter) {
    console.log(`[merge] CARDS_LANGUAGE_FILTER=${languageFilter}`)
  }

  const pool = new pg.Pool({ connectionString: dbUrl })
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('TRUNCATE TABLE public.card_projection')

    const insertResult = languageFilter
      ? await client.query(insertSql, [languageFilter])
      : await client.query(insertSql)

    await client.query('COMMIT')

    const elapsed = Date.now() - startedAt
    console.log(
      `[merge] 完了: ${new Date().toISOString()} 挿入行数=${insertResult.rowCount ?? 'unknown'} 所要時間=${formatDurationMs(elapsed)}`
    )
  } catch (err) {
    try {
      await client.query('ROLLBACK')
    } catch (rollbackErr) {
      console.error('[merge] ROLLBACK 失敗:', rollbackErr)
    }
    console.error('[merge] 失敗（ロールバック済みのため card_projection は更新されていません）:', err)
    process.exitCode = 1
  } finally {
    client.release()
    await pool.end()
  }
}

function maskUrl(url) {
  try {
    const u = new URL(url)
    if (u.password) u.password = '***'
    return u.toString()
  } catch {
    return '(invalid url)'
  }
}

main().catch((err) => {
  console.error('[merge] 未処理エラー:', err)
  process.exitCode = 1
})
