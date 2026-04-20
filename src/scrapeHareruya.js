/**
 * scrapeHareruya.js
 *
 * 晴れる屋2 Shopify API から全カード情報をスクレイピングし、
 * card_projection の set_code / card_number を補完する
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
const CACHE_FILE = path.join(__dirname, '..', 'hareruya_cache.json')
const SKIP_SCRAPE = process.argv.includes('--skip-scrape')

// ─────────────────────────────────────────────────────────────────────
// 晴れる屋セットコード → card_projection で使うセットコード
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

// card_projection.series → set_code 直接マッピング
// (set_code が NULL のカードに対してseriesから推定)
const SERIES_TO_SET_CODE = {
  'SV-P プロモーションカード':          'SV-P',
  'PCG-P プロモーションカード':         'PCG-P',
  'DP-P プロモーションカード':          'DP-P',
  'ADV-P プロモーションカード':         'ADV-P',
  'DPt-P プロモーションカード':         'DPt-P',
  'コロコロコミック プロモカード':       'PMCG-P',
  '番号なしプロモカード':               'PMCG-P',
  'プロモーションカード':               'PMCG-P',
  'T プロモーションカード':             'T-P',
  'PLAYプロモカード':                  'PLAY-P',
  'PPPプロモカード':                   'PPP-P',
  '日本版 CDプロモ':                   'CD-P',
  'ポケモンカードファンクラブ':          'FAN-P',
  'ポケモンカード情報 プロモカード':     'INFO-P',
  // 南の島 = Southern Island
  '南の島':                           'OPM',
  // Vending Machine
  '自動販売機カード シリーズ1（青）':    'VM1',
  '自動販売機カード シリーズ2（赤）':    'VM2',
  '自動販売機カード シリーズ3（緑）':    'VM3',
  // Gym decks
  'シティジムデッキ':                  'GYM',
  // Intro packs
  'Introパック (フシギダネ)':           'INTRO-B',
  'Introパック (ゼニガメ)':             'INTRO-S',
  'Introパック Neo (チコリータ)':        'INTRO-NEO-C',
  'Introパック Neo (ワニノコ)':          'INTRO-NEO-T',
  // Entry packs
  'はじめようポケモンカード エントリーパック':   'ENTRY',
  'はじめようポケモンカード エントリーパック08': 'ENTRY08',
  'エントリーパックDPt ディアルガ':     'ENTRY-DPt-D',
  'エントリーパックDPt ギラティナ':     'ENTRY-DPt-G',
  'エントリーパックDPt パルキア':       'ENTRY-DPt-P',
  // McDonald's
  'マクドナルド Pokémon-e ミニマムパック': 'MC-E',
  // Battle decks & SP decks
  'バトルアカデミー':                  'BATTLE-ACAD',
  'バトルデッキ ヒードラン VS レジギガス': 'DK-DP-HR',
  'バトルデッキ ガブリアス SP VS リザードン SP': 'DK-DP-GC',
  'バトルデッキ ゴウカザル VS エルレイド': 'DK-DP-IE',
  'バトルデッキ ギラティナ VS ディアルガ': 'DK-Pt-GD',
  'バトルデッキ ミュウツー VS ゲノセクト': 'DK-BW-MG',
  'バトルデッキ ブーバーン VS エレキブル': 'DK-DP-BE',
  'ルカリオ&ヘルガー バトルデッキ':   'DK-DP-LH',
  // Constructed starter decks
  'サーナイトex 構築済みスタンダードデッキ': 'STD-GARDE',
  'バンギラスex 構築済みスタンダードデッキ': 'STD-TYRA',
  'ラムパルドex 構築済みハーフデッキ': 'HALF-RAM',
  'ゼルネアス ハーフデッキ':          'HALF-XERN',
  'キモリ 構築済みスターターデッキ':  'STARTS-T',
  'フライゴン 構築済みスターターデッキ': 'STARTS-FLY',
  'ボーマンダ 構築済みスターターデッキ': 'STARTS-SAL',
  'ミュウ 構築済みスターターデッキ':  'STARTS-MEW',
  'バクフーン 構築済みスターターデッキ': 'STARTS-TYP',
  'メガニウム 構築済みスターターデッキ': 'STARTS-MEG',
  'オーダイル 構築済みスターターデッキ': 'STARTS-FER',
  'メタグロス 構築済みスターターデッキ': 'STARTS-META',
  'アチャモ 構築済みスターターデッキ': 'STARTS-TOR',
  // Deck kits
  'デッキキット マグマ団':             'DK-MAGMA',
  'デッキキット アクア団':             'DK-AQUA',
  'デッキキット':                      'DK',
  'デッキキット シルバー':              'DK-SILVER',
  'BREAKスターターパック':             'DK-BREAK',
  'カメックス＋キュレムEXコンボデッキ': 'DK-BW-BC',
  'クイックスターターギフトセット（赤デッキ）': 'QS-RED',
  'クイックスターターギフトセット（緑デッキ）': 'QS-GRN',
  // Movie/Event
  '映画公開記念 ランダムパック2009':    'MOVIE-P-2009',
  '映画館限定VSパック':                'MOVIE-VS',
  '映画記念VSパック':                  'MOVIE-VS-P',
  '劇場公開10周年記念セット':           'MOVIE-10TH',
  '劇場公開11周年記念セット':           'MOVIE-11TH',
  'ワールドホビーフェア':              'WHF-P',
  // Starter decks (ADV/DP era)
  'アブソル 構築済みスターターデッキ':  'STARTS-A',
  'ミズゴロウ 構築済みスターターデッキ': 'STARTS-M',
  'デオキシス 構築済みスターターデッキ': 'STARTS-D',
  // No Rarity / Special
  '拡張パック（レアリティなし）':       'OP00',
  'Gym Challenge':                       'PMCG6',
  // Neo Premium Files
  'Neoプレミアムファイル1':             'neo-P1',
  'Neoプレミアムファイル2':             'neo-P2',
  'Neoプレミアムファイル3':             'neo-P3',
  // SV energies
  'スカーレット&バイオレット エネルギーカードセット': 'SV-ENERGY',
  // Holon quarter decks
  'ホロンの研究塔 水の四分の一デッキ':  'PCG6-W',
  'ホロンの研究塔 炎の四分の一デッキ':  'PCG6-F',
  'ホロンの研究塔 雷の四分の一デッキ':  'PCG6-L',
  // Battle Starter
  'バトルスターターデッキ (ドダイトス)': 'STD-TORT',
  // Half decks
  'トリデプス 構築済みハーフデッキ':    'HALF-BAST',
  // Other
  '乱闘！ポケモンスクランブル':         'SCRAMBLE-P',
  'バトルロード':                       'BATTLE-RD',
  'わたしはポケモンカードになった':      'BOOK-P',
  'ギフトボックス ミュウ・ルカリオ (ルカリオ 四分の一デッキ)': 'GIFT-ML-L',
  'エメラルドギフトボックス (デオキシス)': 'GIFT-EM-D',
  '強化拡張パック「チャンピオンロード」': 'SM6b',
  '拡張パック「M(メガ)マスターデッキビルドBOX スピードスタイル」': 'M-MDBB-S',
  '拡張パック「M(メガ)マスターデッキビルドBOX パワースタイル」': 'M-MDBB-P',
}

// 名前正規化: 表記揺れを吸収
function normName(name) {
  return name
    .replace(/ヴ/g, 'ブ')
    .replace(/[ \t]/g, '')
    .replace(/ー/g, 'ー')
    // アンノーン系: [K] → K, [X] → X
    .replace(/\[([A-Z!?])\]/g, '$1')
    // 小文字カタカナ → 大文字
    .replace(/ァ/g, 'ア').replace(/ィ/g, 'イ').replace(/ゥ/g, 'ウ')
    .replace(/ェ/g, 'エ').replace(/ォ/g, 'オ')
    .replace(/ャ/g, 'ヤ').replace(/ュ/g, 'ユ').replace(/ョ/g, 'ヨ')
    .replace(/ッ/g, 'ツ')
    .replace(/ぁ/g, 'あ').replace(/ぃ/g, 'い').replace(/ぅ/g, 'う')
    .replace(/ぇ/g, 'え').replace(/ぉ/g, 'お')
    .replace(/ゃ/g, 'や').replace(/ゅ/g, 'ゆ').replace(/ょ/g, 'よ')
    .replace(/っ/g, 'つ')
    // 博士 → はかせ
    .replace(/博士/g, 'はかせ')
    // エネルギー名のバリアント: コロン以降を削除（"基本水エネルギー:25th" → "基本水エネルギー"）
    .replace(/:.*$/, '')
    // 基本エネルギーの "基本" プレフィックスを正規化（DB側が省略していることがある）
    // ここでは追加せず、lookup 登録時に両方登録する方式で対応
    .toLowerCase()
}

// タイトルパース
function parseTitle(title) {
  const setMatch = title.match(/\[([^\]]+)\]$/)
  if (!setMatch) return null
  const hareSetCode = setMatch[1]

  const numMatch = title.match(/〈([^〉]+)〉/)
  if (!numMatch) return null
  const rawNum = numMatch[1].trim()
  const cardNumber = (rawNum === '-' || rawNum === '') ? null : rawNum

  const beforeNum = title.slice(0, numMatch.index).trim()
  const withoutType = beforeNum.replace(/\{[^}]*\}$/, '').trim()
  const withoutRarity = withoutType.replace(/\([^)]+\)$/, '').trim()
  const cardName = withoutRarity.trim()

  const ourSetCode = HARE_TO_OUR[hareSetCode] ?? hareSetCode
  return { cardName, cardNumber, hareSetCode, ourSetCode }
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchProducts(collectionHandle) {
  const all = []
  let page = 1
  while (true) {
    await sleep(150)
    const url = `https://www.hareruya2.com/collections/${collectionHandle}/products.json?limit=250&page=${page}`
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) return all
      const data = await res.json()
      const products = data.products ?? []
      if (products.length === 0) break
      all.push(...products)
      if (products.length < 250) break
      page++
    } catch { break }
  }
  return all
}

async function main() {
  const dbUrl = resolveDatabaseUrl()
  const pool = new pg.Pool({ connectionString: dbUrl })
  const client = await pool.connect()

  // ─────────────────────────────────────────────────────
  // lookup 構築 (スクレイピング or キャッシュ)
  // lookup: Map<ourSetCode, Map<normName, {original, cardNumber}>>
  // ─────────────────────────────────────────────────────

  // lookup[setCode][normName] = { original: cardName, cardNumber }
  // allNames[normName] = [{setCode, original, cardNumber}]  ← set_code NULL用
  const lookup = new Map()        // setCode → Map<normName, {original, cardNumber}>
  const setCodeLookup = new Map() // setCode → Set<normName>
  const allNamesMap = new Map()   // normName → [{setCode, original, cardNumber}]

  let totalProducts = 0, totalParsed = 0

  if (SKIP_SCRAPE) {
    console.log('=== キャッシュからデータ読み込み ===')
    const cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'))
    for (const { cardName, cardNumber, ourSetCode } of cache) {
      registerCard(cardName, cardNumber, ourSetCode)
    }
    console.log(`キャッシュ読み込み完了: ${cache.length} 件`)
  } else {
    console.log('=== PHASE 1: コレクション一覧取得 ===')
    const sitemapRes = await fetch('https://www.hareruya2.com/sitemap_collections_1.xml?from=469609447744&to=512172032320')
    const sitemapText = await sitemapRes.text()
    const handles = [...sitemapText.matchAll(/<loc>(https:\/\/www\.hareruya2\.com\/collections\/([^<]+))<\/loc>/g)]
      .map(m => m[2])
      .filter(h => !h.includes('/en/') && h !== 'all' && h !== '')

    console.log(`コレクション数: ${handles.length}`)
    console.log('\n=== PHASE 2: スクレイピング ===')

    const cacheData = []
    let colCount = 0
    for (const handle of handles) {
      colCount++
      if (colCount % 100 === 0) console.log(`  ${colCount}/${handles.length} (${totalParsed}件)`)

      const products = await fetchProducts(handle)
      totalProducts += products.length

      for (const product of products) {
        const parsed = parseTitle(product.title ?? '')
        if (!parsed) continue
        const { cardName, cardNumber, ourSetCode } = parsed
        registerCard(cardName, cardNumber, ourSetCode)
        cacheData.push({ cardName, cardNumber, ourSetCode })
        totalParsed++
      }
    }

    await fs.writeFile(CACHE_FILE, JSON.stringify(cacheData), 'utf8')
    console.log(`スクレイピング完了: ${totalProducts} 商品, ${totalParsed} 件キャッシュ保存`)
  }

  function registerCard(cardName, cardNumber, ourSetCode) {
    const norm = normName(cardName)

    // setCode別lookup
    if (!lookup.has(ourSetCode)) lookup.set(ourSetCode, new Map())
    const setMap = lookup.get(ourSetCode)
    if (cardNumber && !setMap.has(norm)) {
      setMap.set(norm, { original: cardName, cardNumber })
    }

    // 基本エネルギーの短縮形も登録 ("基本水エネルギー" → "水エネルギー")
    if (cardNumber) {
      const shortNorm = norm.replace(/^基本/, '')
      if (shortNorm !== norm && !setMap.has(shortNorm)) {
        setMap.set(shortNorm, { original: cardName, cardNumber })
      }
    }

    // setCodeLookup (card_number なし用)
    if (!setCodeLookup.has(ourSetCode)) setCodeLookup.set(ourSetCode, new Set())
    setCodeLookup.get(ourSetCode).add(norm)

    // 全名前マップ (set_code NULL 用)
    if (!allNamesMap.has(norm)) allNamesMap.set(norm, [])
    const existing = allNamesMap.get(norm)
    if (cardNumber && !existing.find(e => e.setCode === ourSetCode)) {
      existing.push({ setCode: ourSetCode, original: cardName, cardNumber })
    }
  }

  // ─────────────────────────────────────────────────────
  // PHASE 3: card_projection 補完
  // ─────────────────────────────────────────────────────
  console.log('\n=== PHASE 3: card_projection 補完 ===')

  const { rows: targets } = await client.query(`
    SELECT id, name, set_code, card_number, series
    FROM card_projection
    WHERE (set_code IS NULL OR set_code = '')
       OR (card_number IS NULL OR card_number = '')
  `)
  console.log(`補完対象: ${targets.length} 行`)

  let setCodeUpd = 0, cardNumUpd = 0, bothUpd = 0
  const unmatched = []

  await client.query('BEGIN')

  for (const row of targets) {
    const rawName = row.name?.trim() ?? ''
    if (!rawName) { unmatched.push(row); continue }
    const norm = normName(rawName)

    let newSetCode = row.set_code || null
    let newCardNum = row.card_number || null

    if (newSetCode) {
      // set_code あり、card_number なし → set_code でlookup
      const setMap = lookup.get(newSetCode)
      if (setMap?.has(norm)) {
        newCardNum = setMap.get(norm).cardNumber
      }
    } else {
      // set_code なし → series から推定 or 名前で全検索
      const seriesSetCode = SERIES_TO_SET_CODE[row.series?.trim() ?? '']

      if (seriesSetCode) {
        // series から set_code が確定
        newSetCode = seriesSetCode
        const setMap = lookup.get(seriesSetCode)
        if (setMap?.has(norm)) newCardNum = setMap.get(norm).cardNumber
      } else {
        // 名前で全セット検索 (一意マッチのみ採用)
        const candidates = allNamesMap.get(norm) ?? []
        if (candidates.length === 1) {
          newSetCode = candidates[0].setCode
          newCardNum = candidates[0].cardNumber
        } else if (candidates.length > 1 && row.card_number) {
          // card_number がある → set_code のみ探す
          // card_number の形式が一致するものを優先
          const match = candidates.find(c => c.cardNumber === row.card_number)
          if (match) newSetCode = match.setCode
        }
        if (!newSetCode) { unmatched.push(row); continue }
      }
    }

    const scChanged = newSetCode && newSetCode !== (row.set_code || null)
    const cnChanged = newCardNum && newCardNum !== (row.card_number || null)
    if (!scChanged && !cnChanged) { unmatched.push(row); continue }

    await client.query(
      `UPDATE card_projection
       SET set_code    = COALESCE(NULLIF($1,''), set_code),
           card_number = COALESCE(NULLIF($2,''), card_number),
           updated_at  = now()
       WHERE id = $3`,
      [scChanged ? newSetCode : null, cnChanged ? newCardNum : null, row.id]
    )

    if (scChanged && cnChanged) bothUpd++
    else if (scChanged) setCodeUpd++
    else if (cnChanged) cardNumUpd++
  }

  await client.query('COMMIT')

  console.log(`\n補完結果:`)
  console.log(`  set_code のみ更新: ${setCodeUpd}`)
  console.log(`  card_number のみ更新: ${cardNumUpd}`)
  console.log(`  両方更新: ${bothUpd}`)
  console.log(`  未マッチ: ${unmatched.length}`)

  // 最終確認
  const [ra, rb] = await Promise.all([
    client.query(`SELECT COUNT(*) FROM card_projection WHERE set_code IS NULL OR set_code = ''`),
    client.query(`SELECT COUNT(*) FROM card_projection WHERE card_number IS NULL OR card_number = ''`),
  ])
  console.log(`\n最終状態:`)
  console.log(`  set_code NULL残り: ${ra.rows[0].count}`)
  console.log(`  card_number NULL残り: ${rb.rows[0].count}`)

  // レポート
  const reportPath = path.join(__dirname, '..', 'hareruya_scrape_report.md')
  let md = `# 晴れる屋スクレイピングレポート\n\n生成日時: ${new Date().toISOString()}\n\n`
  md += `## 補完結果\n| 種別 | 件数 |\n|------|------|\n`
  md += `| set_code のみ更新 | ${setCodeUpd} |\n`
  md += `| card_number のみ更新 | ${cardNumUpd} |\n`
  md += `| 両方更新 | ${bothUpd} |\n`
  md += `| 未マッチ | ${unmatched.length} |\n`
  md += `| set_code NULL残り | ${ra.rows[0].count} |\n`
  md += `| card_number NULL残り | ${rb.rows[0].count} |\n\n`
  md += `## 未マッチ上位100件\n\n| name | set_code | card_number | series |\n|------|---------|-------------|--------|\n`
  for (const r of unmatched.slice(0, 100)) {
    md += `| ${r.name ?? ''} | ${r.set_code ?? ''} | ${r.card_number ?? ''} | ${r.series ?? ''} |\n`
  }
  await fs.writeFile(reportPath, md, 'utf8')
  console.log(`レポート: hareruya_scrape_report.md`)

  client.release()
  await pool.end()
}

main().catch(e => { console.error(e); process.exitCode = 1 })
