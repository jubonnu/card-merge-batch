/**
 * scrapeHareryaTypeRarity.js
 *
 * 晴れる屋2 Shopify API から全コレクションをスクレイピングし、
 * card_projection の type / rarity を補完する
 *
 * タイトル形式: {カード名}({レアリティ}){タイプ}〈{カード番号}〉[{セットコード}]
 *
 * --skip-scrape フラグ: スクレイピングをスキップしてキャッシュを使用
 */

import './bootstrapEnv.js'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { resolveDatabaseUrl } from './resolveDatabaseUrl.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CACHE_FILE = path.join(__dirname, '..', 'hareruya_type_rarity_cache.json')
const SKIP_SCRAPE = process.argv.includes('--skip-scrape')

// ─────────────────────────────────────────────────────────────────────
// 晴れる屋セットコード → card_projection で使うセットコード (scrapeHareruya.js と同一)
// ─────────────────────────────────────────────────────────────────────
const HARE_TO_OUR = {
  'OP1': 'PMCG1', 'OP2': 'PMCG2', 'OP3': 'PMCG3', 'OP4': 'PMCG4',
  'OPG1': 'PMCG5', 'OPG2': 'PMCG6', 'PMCG-P': 'PMCG-P',
  'OPQ': 'OPQ', 'OPE': 'OPE', 'OPM': 'OPM',
  'OP00': 'OP00',
  'OPG-NT': 'OPG-NT', 'OPG-HK': 'OPG-HK', 'OPG-KM': 'OPG-KM',
  'OPG-TE': 'OPG-TE', 'OPG-GK': 'OPG-GK', 'OPG-YN': 'OPG-YN',
  'neo1': 'neo1', 'neo2': 'neo2', 'neo3': 'neo3', 'neo4': 'neo4',
  'neo-P': 'neo-P', 'neoP1': 'neo-P1', 'neoP2': 'neo-P2', 'neoP3': 'neo-P3',
  'VS1': 'VS1', 'VS-P': 'VS-P',
  'web': 'web1',
  'eS': 'E1', 'e1': 'E1', 'e2': 'E2', 'e3': 'E3', 'e4': 'E4', 'e5': 'E5',
  'eVS': 'eVS', 'eM': 'eM', 'e-P': 'e-P',
  'AD1': 'ADV1', 'AD2': 'ADV2', 'AD3': 'ADV3', 'ADEX': 'ADV4', 'AD4': 'ADV5',
  'ADS-1k': 'ADS-1k', 'ADS-1m': 'ADS-1m', 'ADS-2f': 'ADS-2f', 'ADS-2b': 'ADS-2b',
  'AD-dm': 'AD-dm', 'AD-da': 'AD-da', 'ADS-3m': 'ADS-3m', 'ADg': 'ADg',
  'ADVS': 'ADVS', 'AD-P': 'ADV-P',
  'P1': 'PCG1', 'P2': 'PCG2', 'P3': 'PCG3', 'P4': 'PCG4', 'P5': 'PCG5',
  'P6': 'PCG6', 'P7': 'PCG7', 'P8': 'PCG8', 'P9': 'PCG9', 'PWCP': 'PCG10',
  'P-P': 'PCG-P',
  'PVS-M': 'PVS-M', 'PVSｰD': 'PVS-D', 'PVSｰR': 'PVS-R', 'PPF': 'PPF',
  'PS-2D': 'PS-2D', 'PS-2R': 'PS-2R', 'PDｰbl': 'PD-bl', 'PDｰsl': 'PD-sl',
  'PSｰ3g': 'PS-3g', 'PSｰ3w': 'PS-3w', 'PSｰ3fr': 'PS-3fr', 'PS-4M': 'PS-4M',
  'PS-5G': 'PS-5G', 'PS-5K': 'PS-5K', 'PS-6S': 'PS-6S',
  'PQ-g': 'PQ-g', 'PQ-fr': 'PQ-fr', 'PQ-w': 'PQ-w', 'PQ-l': 'PQ-l',
  'PQ‐fg': 'PQ-fg', 'PGｰe': 'PG-e',
  'DP1': 'DP1', 'DP2': 'DP2', 'DP3': 'DP3', 'DP4': 'DP4', 'DP5': 'DP5', 'DP6': 'DP6',
  'DPE': 'DPE', 'DP2D': 'DP2D', 'DP3D': 'DP3D', 'DP4S': 'DP4S',
  'DPE08': 'DPE08', 'DP6S-G': 'DP6S-G', 'DP10th': 'DP10th', 'DPM08': 'DPM08',
  'DP-P': 'DP-P',
  'Pt1': 'DPt1', 'Pt2': 'DPt2', 'Pt3': 'DPt3', 'Pt4': 'DPt4',
  'Pt4S-gf': 'Pt4S-gf', 'Pt4S-lp': 'Pt4S-lp',
  'PtC-R': 'PtC-R', 'PtC-S': 'PtC-S', 'PtC-M': 'PtC-M', 'PtRan': 'PtRan',
  'Pt-P': 'DPt-P',
  'L1-r': 'L1a', 'L1-l': 'L1b', 'L2-da': 'L2', 'L2-m': 'L2', 'L3-B': 'L3',
  'LL': 'LL', 'B-fr': 'B-fr', 'B-w': 'B-w', 'B-l': 'B-l', 'PW': 'PW',
  'BW1': 'BW1', 'BW1-b': 'BW1b', 'BW1-w': 'BW1w', 'BW2': 'BW2',
  'BW3-p': 'BW3p', 'BW3-l': 'BW3l', 'BW4': 'BW4', 'BW5-o': 'BW5o',
  'BW6-l': 'BW6l', 'BW6-r': 'BW6r', 'BW7': 'BW7', 'BW8-p': 'BW8p', 'BW9': 'BW9',
  'DS': 'BW-DS', 'SC': 'BW-SC', 'EBB': 'BW-EBB', 'HS-K': 'BW-HSK',
  'XY1a': 'XY1a', 'XY1b': 'XY1b', 'XY2': 'XY2', 'XY3': 'XY3', 'XY4': 'XY4',
  'XY5a': 'XY5a', 'XY5b': 'XY5b',
  'CP1': 'CP1', 'CP2': 'CP2', 'CP3': 'CP3', 'CP4': 'CP4', 'CP5': 'CP5', 'CP6': 'CP6',
  'XY6': 'XY6', 'XY7': 'XY7', 'XY8a': 'XY8a', 'XY8b': 'XY8b',
  'XY9': 'XY9', 'XY10': 'XY10', 'XY11a': 'XY11a', 'XY11b': 'XY11b',
  'SM0': 'SM0', 'SM1M': 'SM1M', 'SM1S': 'SM1S', 'SM1+': 'SM1+',
  'SM2K': 'SM2K', 'SM2L': 'SM2L', 'sm2+': 'sm2+',
  'SM3H': 'SM3H', 'SM3N': 'SM3N', 'SM3+': 'SM3+',
  'SM4A': 'SM4A', 'SM4S': 'SM4S', 'SM4+': 'SM4+',
  'SM5S': 'SM5S', 'SM5M': 'SM5M', 'SM5+': 'SM5+',
  'SM6': 'SM6', 'SM6a': 'SM6a', 'SM6b': 'SM6b',
  'SM7': 'SM7', 'SM7a': 'SM7a', 'SM7b': 'SM7b',
  'SM8': 'SM8', 'SM8a': 'SM8a', 'SM8b': 'SM8b',
  'SM9': 'SM9', 'SM9a': 'SM9a', 'SM9b': 'SM9b',
  'SM10': 'SM10', 'SM10a': 'sn10a', 'SM10b': 'SM10b',
  'SM11': 'sn11', 'SM11a': 'SM11a', 'SM11b': 'SM11b',
  'SM12': 'SM12', 'SM12a': 'SM12a', 'SMP2': 'SMP2',
  'S1W': 'S1W', 'S1H': 'S1H', 'S1a': 'S1a',
  'S2': 'S2', 'S2a': 'S2a', 'S3': 'S3', 'S3a': 'S3a',
  'S4': 'S4', 'S4a': 'S4a',
  'S5I': 'S5I', 'S5R': 'S5R', 'S5a': 'S5a',
  'S6K': 'S6K', 'S6H': 'S6H', 'S6a': 'S6a',
  'S7R': 'S7R', 'S7D': 'S7D',
  'S8': 'S8', 'S8a': 'S8a', 'S8b': 'S8b',
  'S9': 'S9', 'S9a': 'S9a',
  'S10D': 'S10D', 'S10P': 'S10P', 'S10a': 'S10a', 'S10b': 'S10b',
  'S11': 'S11', 'S11a': 'S11a', 'S12': 'S12', 'S12a': 'S12a',
  'SV1S': 'SV1S', 'SV1V': 'SV1V', 'SV1a': 'SV1a',
  'SV2a': 'SV2a', 'SV2D': 'SV2D', 'SV2P': 'SV2P',
  'SV3': 'SV3', 'SV3a': 'SV3a',
  'SV4K': 'SV4K', 'SV4M': 'SV4M', 'SV4a': 'SV4a',
  'SV5a': 'SV5a', 'SV5K': 'SV5K', 'SV5M': 'SV5M',
  'SV6': 'SV6', 'SV6a': 'SV6a', 'SV7': 'SV7', 'SV7a': 'SV7a',
  'SV8': 'SV8', 'SV8a': 'SV8a', 'SV9': 'SV9', 'SV9a': 'SV9a',
  'SV10': 'SV10', 'SV11B': 'SV11B', 'SV11W': 'SV11W',
  'SVLS': 'SVLS', 'SVK': 'SVK', 'SVLN': 'SVLN', 'SV-P': 'SV-P',
  'M1S': 'M1S', 'M3': 'M3',
}

// タイトルパース: name / rarity / type / cardNumber / ourSetCode を抽出
function parseTitle(title) {
  // セットコード [...]
  const setMatch = title.match(/\[([^\]]+)\]$/)
  if (!setMatch) return null
  const hareSetCode = setMatch[1]

  // カード番号 〈...〉
  const numMatch = title.match(/〈([^〉]+)〉/)
  if (!numMatch) return null
  const rawNum = numMatch[1].trim()
  const cardNumber = (rawNum === '-' || rawNum === '') ? null : rawNum

  // 〈...〉より前の部分
  const beforeNum = title.slice(0, numMatch.index).trim()

  // タイプ {...} (末尾)
  const typeMatch = beforeNum.match(/\{([^}]+)\}$/)
  const cardType = typeMatch ? typeMatch[1].trim() : null
  const withoutType = typeMatch ? beforeNum.slice(0, typeMatch.index).trim() : beforeNum

  // レアリティ (...) (末尾)
  const rarityMatch = withoutType.match(/\(([^)]+)\)$/)
  const rarity = rarityMatch ? rarityMatch[1].trim() : null
  const withoutRarity = rarityMatch ? withoutType.slice(0, rarityMatch.index).trim() : withoutType

  const cardName = withoutRarity.trim()
  const ourSetCode = HARE_TO_OUR[hareSetCode] ?? hareSetCode

  return { cardName, cardNumber, ourSetCode, rarity, type: cardType }
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchAllPages(collectionHandle) {
  const all = []
  let page = 1
  while (true) {
    await sleep(150)
    const url = `https://www.hareruya2.com/collections/${collectionHandle}/products.json?limit=250&page=${page}`
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) break
      const data = await res.json()
      const products = data.products ?? []
      if (products.length === 0) break
      all.push(...products)
      if (products.length < 250) break
      page++
    } catch {
      break
    }
  }
  return all
}

async function main() {
  const dbUrl = resolveDatabaseUrl()
  const pool = new pg.Pool({ connectionString: dbUrl })
  const client = await pool.connect()

  // ─────────────────────────────────────────────────────
  // PHASE 1: スクレイピング or キャッシュ読み込み
  // lookup: Map<ourSetCode+'/'+cardNumber, {rarity, type}>
  // ─────────────────────────────────────────────────────
  const lookup = new Map() // `${ourSetCode}/${cardNumber}` → {rarity, type}

  function registerEntry(entry) {
    const { cardNumber, ourSetCode, rarity, type } = entry
    if (!cardNumber || !ourSetCode) return
    const key = `${ourSetCode}/${cardNumber}`
    if (!lookup.has(key)) {
      lookup.set(key, { rarity, type })
    }
  }

  if (SKIP_SCRAPE) {
    console.log('=== キャッシュからデータ読み込み ===')
    const cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'))
    for (const entry of cache) registerEntry(entry)
    console.log(`キャッシュ読み込み完了: ${cache.length} 件`)
  } else {
    console.log('=== PHASE 1: コレクション一覧取得 (sitemap) ===')
    const sitemapRes = await fetch('https://www.hareruya2.com/sitemap_collections_1.xml?from=469609447744&to=512172032320')
    const sitemapText = await sitemapRes.text()
    const handles = [...sitemapText.matchAll(/<loc>(https:\/\/www\.hareruya2\.com\/collections\/([^<]+))<\/loc>/g)]
      .map(m => m[2])
      .filter(h => !h.includes('/en/') && h !== 'all' && h !== '')
    console.log(`コレクション数: ${handles.length}`)

    console.log('\n=== PHASE 2: 全コレクション スクレイピング ===')
    const cacheData = []
    let colCount = 0, totalParsed = 0

    for (const handle of handles) {
      colCount++
      if (colCount % 50 === 0) console.log(`  ${colCount}/${handles.length} コレクション処理済み (${totalParsed} 件)`)

      const products = await fetchAllPages(handle)
      for (const product of products) {
        const parsed = parseTitle(product.title ?? '')
        if (!parsed) continue
        registerEntry(parsed)
        cacheData.push(parsed)
        totalParsed++
      }
    }

    await fs.writeFile(CACHE_FILE, JSON.stringify(cacheData), 'utf8')
    console.log(`スクレイピング完了: ${totalParsed} 件 / lookup ${lookup.size} エントリ`)
  }

  // ─────────────────────────────────────────────────────
  // PHASE 3: card_projection 補完
  // type / rarity が NULL のレコードを set_code + card_number で検索
  // ─────────────────────────────────────────────────────
  console.log('\n=== PHASE 3: card_projection 補完 ===')

  const { rows: targets } = await client.query(`
    SELECT id, set_code, card_number, type, rarity
    FROM card_projection
    WHERE (type IS NULL OR type = '')
       OR (rarity IS NULL OR rarity = '')
  `)
  console.log(`補完対象: ${targets.length} 行`)

  let typeUpd = 0, rarityUpd = 0, bothUpd = 0, skipped = 0

  await client.query('BEGIN')

  for (const row of targets) {
    const sc = row.set_code?.trim()
    const cn = row.card_number?.trim()
    if (!sc || !cn) { skipped++; continue }

    const entry = lookup.get(`${sc}/${cn}`)
    if (!entry) { skipped++; continue }

    const newType   = (!row.type   || row.type === '')   ? (entry.type ?? null)   : null
    const newRarity = (!row.rarity || row.rarity === '') ? (entry.rarity ?? null) : null

    const typeChanged   = newType   !== null
    const rarityChanged = newRarity !== null

    if (!typeChanged && !rarityChanged) { skipped++; continue }

    await client.query(
      `UPDATE card_projection
       SET type       = COALESCE(NULLIF($1, ''), type),
           rarity     = COALESCE(NULLIF($2, ''), rarity),
           updated_at = now()
       WHERE id = $3`,
      [typeChanged ? newType : null, rarityChanged ? newRarity : null, row.id]
    )

    if (typeChanged && rarityChanged) bothUpd++
    else if (typeChanged) typeUpd++
    else if (rarityChanged) rarityUpd++
  }

  await client.query('COMMIT')

  console.log(`\n補完結果:`)
  console.log(`  type のみ更新:   ${typeUpd}`)
  console.log(`  rarity のみ更新: ${rarityUpd}`)
  console.log(`  両方更新:        ${bothUpd}`)
  console.log(`  スキップ:        ${skipped}`)

  // 最終確認
  const [ra, rb] = await Promise.all([
    client.query(`SELECT COUNT(*) FROM card_projection WHERE type IS NULL OR type = ''`),
    client.query(`SELECT COUNT(*) FROM card_projection WHERE rarity IS NULL OR rarity = ''`),
  ])
  console.log(`\n最終状態:`)
  console.log(`  type NULL 残り:   ${ra.rows[0].count}`)
  console.log(`  rarity NULL 残り: ${rb.rows[0].count}`)

  // レポート
  const reportPath = path.join(__dirname, '..', 'type_rarity_report.md')
  const md = [
    `# type/rarity 補完レポート`,
    ``,
    `生成日時: ${new Date().toISOString()}`,
    ``,
    `## 補完結果`,
    `| 種別 | 件数 |`,
    `|------|------|`,
    `| type のみ更新   | ${typeUpd} |`,
    `| rarity のみ更新 | ${rarityUpd} |`,
    `| 両方更新        | ${bothUpd} |`,
    `| スキップ        | ${skipped} |`,
    `| type NULL 残り   | ${ra.rows[0].count} |`,
    `| rarity NULL 残り | ${rb.rows[0].count} |`,
  ].join('\n')
  await fs.writeFile(reportPath, md, 'utf8')
  console.log(`\nレポート: type_rarity_report.md`)

  client.release()
  await pool.end()
}

main().catch(e => { console.error(e); process.exitCode = 1 })
