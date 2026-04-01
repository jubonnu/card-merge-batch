/**
 * node-pg 用の接続 URI を解決する。
 * 1) DATABASE_URL があればそのまま
 * 2) なければ SUPABASE_URL（https://{ref}.supabase.co）＋ DB パスワードから組み立て
 *    - Direct: db.{ref}.supabase.co（IPv6 のみで ENOTFOUND になりやすい）
 *    - Session pooler: USE_SUPABASE_SESSION_POOLER + SUPABASE_POOLER_REGION または SUPABASE_DB_HOST 指定
 */

function getDbPassword() {
  return (
    process.env.SUPABASE_DB_PASSWORD?.trim() ||
    process.env.POSTGRES_PASSWORD?.trim() ||
    process.env.DATABASE_PASSWORD?.trim() ||
    ''
  )
}

function truthyEnv(name) {
  const v = process.env[name]?.trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes'
}

/**
 * Dashboard の Direct URI（db.{ref}.supabase.co）のままだと IPv6/DNS で ENOTFOUND になりやすい。
 * SUPABASE_POOLER_REGION があればプーラー URI に差し替え（USE_SUPABASE_SESSION_POOLER=1 も従来どおり有効）。
 * 無効化: SUPABASE_DIRECT_DB=1
 */
function rewriteDirectDatabaseUrlToSessionPooler(databaseUrl) {
  if (truthyEnv('SUPABASE_DIRECT_DB')) return null

  const region = process.env.SUPABASE_POOLER_REGION?.trim()
  const usePoolerFlag = truthyEnv('USE_SUPABASE_SESSION_POOLER')
  if (!region && !usePoolerFlag) return null
  if (!region && usePoolerFlag) {
    throw new Error(
      'USE_SUPABASE_SESSION_POOLER=1 のときは SUPABASE_POOLER_REGION も必要です（例: ap-northeast-1）。' +
        ' または Connect の Session pooler の postgresql://... を DATABASE_URL に貼ってください。'
    )
  }

  let u
  try {
    u = new URL(databaseUrl)
  } catch {
    return null
  }

  const m = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)
  if (!m) return null

  const ref = m[1]
  const password = u.password
  const port = u.port || '5432'
  const database = (u.pathname || '/postgres').replace(/^\//, '') || 'postgres'
  const user = `postgres.${ref}`
  const host = `aws-0-${region}.pooler.supabase.com`

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`
}

/**
 * @returns {string} postgresql://...
 */
export function resolveDatabaseUrl() {
  const explicit = process.env.DATABASE_URL?.trim()
  if (explicit) {
    const pooler = rewriteDirectDatabaseUrlToSessionPooler(explicit)
    if (pooler) return pooler
    return explicit
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim()
  const password = getDbPassword()

  // 誤って接続 URI を SUPABASE_URL に書いた場合
  if (supabaseUrl?.startsWith('postgresql://') || supabaseUrl?.startsWith('postgres://')) {
    return supabaseUrl
  }

  if (!supabaseUrl || !password) {
    throw new Error(
      '接続設定がありません。DATABASE_URL（postgresql://...）、または ' +
        'SUPABASE_URL + SUPABASE_DB_PASSWORD（Dashboard の Database password。SUPABASE_KEY 等の API キーは不可）を設定してください。'
    )
  }

  let hostname
  try {
    hostname = new URL(supabaseUrl).hostname
  } catch {
    throw new Error(`SUPABASE_URL が無効です: ${supabaseUrl}`)
  }

  // https://{ref}.supabase.co または https://db.{ref}.supabase.co（API の Project URL では後者は非推奨だが許容）
  const match = hostname.match(/^(?:db\.)?([a-z0-9]+)\.supabase\.co$/i)
  if (!match) {
    throw new Error(
      `SUPABASE_URL のホストが *.supabase.co 形式ではありません (${hostname})。` +
        '例: https://xxxx.supabase.co。または Connection string を DATABASE_URL=postgresql://... に直接設定してください。'
    )
  }

  const projectRef = match[1]

  if (truthyEnv('USE_SUPABASE_SESSION_POOLER')) {
    const poolerRegion = process.env.SUPABASE_POOLER_REGION?.trim()
    if (!poolerRegion) {
      throw new Error(
        'USE_SUPABASE_SESSION_POOLER=1 のときは SUPABASE_POOLER_REGION が必要です（例 SUPABASE_POOLER_REGION=ap-northeast-1）。' +
          ' Dashboard の Project Settings → Infrastructure 等でリージョンを確認するか、Connect の Session pooler URI を DATABASE_URL にそのまま貼ってください。'
      )
    }
    const host = `aws-0-${poolerRegion}.pooler.supabase.com`
    const user = `postgres.${projectRef}`
    const database = process.env.SUPABASE_DB_NAME?.trim() || 'postgres'
    const port = process.env.SUPABASE_DB_PORT?.trim() || '5432'
    const encoded = encodeURIComponent(password)
    return `postgresql://${encodeURIComponent(user)}:${encoded}@${host}:${port}/${database}`
  }

  const host =
    process.env.SUPABASE_DB_HOST?.trim() || `db.${projectRef}.supabase.co`
  const user = process.env.SUPABASE_DB_USER?.trim() || 'postgres'
  const database = process.env.SUPABASE_DB_NAME?.trim() || 'postgres'
  const port = process.env.SUPABASE_DB_PORT?.trim() || '5432'
  const encoded = encodeURIComponent(password)

  return `postgresql://${encodeURIComponent(user)}:${encoded}@${host}:${port}/${database}`
}
