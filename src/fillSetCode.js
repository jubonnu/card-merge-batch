/**
 * fillSetCode.js
 *
 * Step 1: cards.set_code を set_name → TCGdex コードで補完
 * Step 2: TCGdex API でカード一覧を取得し cards.card_number を補完
 *         （set_code が埋まったセットのみ対象）
 */

import './bootstrapEnv.js'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { resolveDatabaseUrl } from './resolveDatabaseUrl.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// ─────────────────────────────────────────────────────────
// set_name (cards テーブル) → TCGdex セットコード
// ─────────────────────────────────────────────────────────
const SET_NAME_TO_CODE = {
  // Base Set era (Japanese)
  '拡張パック':                               'PMCG1',
  '拡張パック 第1弾':                         'PMCG1',
  'ポケモンジャングル':                        'PMCG2',
  '化石の秘密':                               'PMCG3',
  'ロケット団':                               'PMCG4',
  '拡張パック 第4弾 拡張パック ロケット団':    'PMCG4',
  'リーダーズスタジアム':                      'PMCG5',
  '闇からの挑戦':                             'PMCG6',
  // Base Set era (English)
  'Expansion Pack':                           'PMCG1',
  'Pokemon Jungle':                           'PMCG2',
  'Mystery of the Fossils':                   'PMCG3',
  "Leaders' Stadium":                         'PMCG5',
  'Challenge from the Darkness':              'PMCG6',
  // Neo era (Japanese)
  '金、銀、新世界へ...':                      'neo1',
  '金・銀・新世界へ…':                        'neo1',
  '遺跡をこえて...':                          'neo2',
  'めざめる伝説':                             'neo3',
  '闇、そして光へ...':                        'neo4',
  '闇を灯す光...と闇…そして光へ':             'neo4',
  // Neo era (English)
  'Gold, Silver, to a New World...':          'neo1',
  'Crossing the Ruins...':                    'neo2',
  'Awakening Legends':                        'neo3',
  'Darkness, and to Light...':               'neo4',
  // VS / Web (Japanese)
  'ポケモンカード★VS':                        'VS1',
  'ポケモンVS':                               'VS1',
  'ポケモンカード★web':                       'web1',
  'ポケモンウェブ':                           'web1',
  // VS / Web (English)
  'Pokemon VS':                               'VS1',
  'Pokemon Web':                              'web1',
  // e-Series (Japanese)
  '基本拡張パック':                           'E1',
  'Pokémon-e スターターデッキ':               'E1',
  '地図にない町':                             'E2',
  '海からの風':                               'E3',
  '拡張パック第3弾 海からの風':               'E3',
  '大地の激闘':                               'E4',
  '裂けた大地':                               'E4',
  '神秘の山':                                 'E5',
  '神秘なる山':                               'E5',
  // e-Series (English)
  'Base Expansion Pack':                      'E1',
  'Pokemon-e Starter Deck':                   'E1',
  'The Town on No Map':                       'E2',
  'Wind from the Sea':                        'E3',
  'Split Earth':                              'E4',
  'Mysterious Mountains':                     'E5',
  // ADV era (Japanese)
  'ADV 拡張パック':                           'ADV1',
  '砂漠のきせき':                             'ADV2',
  '拡張パック「砂漠の奇跡」':                 'ADV2',
  '天空の覇者':                               'ADV3',
  '強化拡張パック「裂空のカリスマ」':         'ADV3',
  '強化拡張パックex1 マグマVSアクア ふたつの野望': 'ADV4',
  '強化拡張パックex1マグマVSアクア ふたつの野望': 'ADV4',
  'とかれた封印':                             'ADV5',
  '解かれた封印':                             'ADV5',
  '拡張パック「果てなき戦技」':               'ADV5',
  // ADV era (English)
  'ADV Expansion Pack':                       'ADV1',
  'Miracle of the Desert':                    'ADV2',
  'Rulers of the Heavens':                    'ADV3',
  'Undone Seal':                              'ADV5',
  // PCG era (Japanese)
  '拡張パック「伝説の飛翔」':                 'PCG1',
  '伝説の飛翔':                               'PCG1',
  '拡張パック「蒼空の激突」':                 'PCG2',
  '蒼空の激突':                               'PCG2',
  '青空の激突':                               'PCG2',
  'ロケット団の逆襲':                         'PCG3',
  '拡張パック「ロケット団の逆襲」':           'PCG3',
  '金の空、銀の海':                           'PCG4',
  '輝く空・銀の海':                           'PCG4',
  '拡張パック「きらめく闇」':                 'PCG4',
  'まぼろしの森':                             'PCG5',
  '拡張パック「蜃気楼の森」':                 'PCG5',
  'ホロンの研究塔':                           'PCG6',
  '拡張パック「ホロンの研究塔」':             'PCG6',
  'ホロンの幻影':                             'PCG7',
  '拡張パック「ホロンの幻影」':               'PCG7',
  'きせきの結晶':                             'PCG8',
  '拡張パック「奇跡の結晶」':                 'PCG8',
  'さいはての攻防':                           'PCG9',
  'ワールドチャンピオンズパック':             'PCG10',
  // PCG era (English)
  'Flight of Legends':                        'PCG1',
  'Clash of the Blue Sky':                    'PCG2',
  'Rocket Gang Strikes Back':                 'PCG3',
  'Golden Sky, Silvery Ocean':                'PCG4',
  'Mirage Forest':                            'PCG5',
  'Holon Research Tower':                     'PCG6',
  'Holon Phantom':                            'PCG7',
  'Miracle Crystal':                          'PCG8',
  'Offense and Defense of the Furthest Ends': 'PCG9',
  'World Champions Pack':                     'PCG10',
  // DP era (Japanese)
  '拡張パック「時空の創造」':                 'DP1',
  '拡張パック「湖の秘密」':                   'DP2',
  '破空の嵐':                                 'DP3',
  // DP era (English — TCGdex にデータなし、set_code のみ補完)
  'Intense Fight in the Destroyed Sky':       'DP3',
  '拡張パック「夜明けの疾走」':               'DP4',
  '拡張パック「嵐の覇者」':                   'DP5',
  '時の果ての絆':                             'DP5',
  '拡張パック「時の果ての絆」':               'DP5',
  'ギャラクシー':                             'DPBP',
  // DPt era
  '拡張パック「ドーンダッシュ」':             'DPt1',
  '拡張パック「ライジングライバル」':         'DPt2',
  'SupremeVictors':                           'DPt3',
  '拡張パック「アルセウス」':                 'DPt4',
  '目覚めのしるし':                           'DPt4',
  // HGSS era
  'ハートゴールドコレクション':              'L1a',
  'ソウルシルバーコレクション':              'L1b',
  'よみがえる伝説':                           'L2',
  '強化パック ロストリンク':                  'LL',
  '頂上大激突':                               'L3',
  // BW era
  'ブラックコレクション':                     'BW1a',
  'ホワイトコレクション':                     'BW1b',
  'レッドコレクション':                       'BW2',
  'エメラルドブレイク':                       'BW3',
  '頂上激突':                                 'BW4',
  '氷の裂け目':                               'BW5',
  'ドラゴンブレード':                         'BW6a',
  'ドラゴンスパイア':                         'BW6b',
  'ギャラクシーV':                            'BW7',
  'バウンティ':                               'BW8',
  'プラズマゲール':                           'BW9',
  'レジェンドトレジャー':                     'BW10',
  'プラズマブラスト':                         'BW11',
  // XY era
  'コレクションX':                            'XY1a',
  'コレクションY':                            'XY1b',
  'ワイルドブレイズ':                         'XY2',
  'ライジングフィスト':                       'XY3',
  'ファントムゲート':                         'XY4',
  'タイダルストーム':                         'XY5a',
  'ガイアボルケーノ':                         'XY5b',
  'マグマ団VSアクア団 ダブルクライシス':      'CP1',
  'エメラルドブレイク':                       'XY6',
  'バンデットリング':                         'XY7',
  '伝説キラコレクション':                     'CP2',
  '青い衝撃':                                 'XY8a',
  '赤い閃光':                                 'XY8b',
  '破天の怒り':                               'XY9',
  'ポケキュンコレクション':                   'CP3',
  'めざめる超王':                             'XY10',
  'プレミアムチャンピオンパック EX×M×BREAK': 'CP4',
  '爆熱の闘士':                               'XY11a',
  '冷酷の反逆者':                             'XY11b',
  'ポケットモンスターカードゲーム 拡張パック 20th Anniversary': 'CP6',
  'ポケモンカードゲーム 拡張パック「20th Anniversary」': 'CP6',
  // SM era
  'コレクションサン':                         'SM1S',
  'コレクションムーン':                       'SM1M',
  'サン＆ムーン':                             'SM1+',
  'キミを待つ島々':                           'SM2K',
  'アローラの月光':                           'SM2L',
  '闘う虹を見たか':                           'SM3H',
  '光を喰らう闇':                             'SM3N',
  'ひかる伝説':                               'SM3+',
  '超次元の暴獣':                             'SM4A',
  '覚醒の勇者':                               'SM4S',
  'GXバトルブースト':                         'SM4+',
  'ウルトラサン':                             'SM5S',
  'ウルトラムーン':                           'SM5M',
  'ウルトラフォース':                         'SM5+',
  '禁断の光':                                 'SM6',
  'ドラゴンストーム':                         'SM6a',
  'チャンピオンロード':                       'SM6b',
  '強化拡張パック「チャンピオンロード」':     'SM6b',
  '裂空のカリスマ':                           'SM7',
  '迅雷スパーク':                             'SM7a',
  'フェアリーライズ':                         'SM7b',
  '超爆インパクト':                           'SM8',
  'ダークオーダー':                           'SM8a',
  'GXウルトラシャイニー':                     'SM8b',
  'GXウルトラシャイニ':                       'SM8b',
  'タッグボルト':                             'SM9',
  'ナイトユニゾン':                           'SM9a',
  'フルメタルウォール':                       'SM9b',
  'ダブルブレイズ':                           'SM10',
  'ジージーエンド':                           'SM10a',
  'スカイレジェンド':                         'SM10b',
  'ミラクルツイン':                           'SM11',
  'リミックスバウト':                         'SM11a',
  'ドリームリーグ':                           'SM11b',
  'オルタージェネシス':                       'SM12',
  'TAG TEAM GX タッグオールスターズ':         'SM12a',
  // SWSH era
  'ソード':                                   'S1W',
  'シールド':                                 'S1H',
  'VMAXライジング':                           'S1a',
  '反逆クラッシュ':                           'S2',
  '爆炎ウォーカー':                           'S2a',
  'ムゲンゾーン':                             'S3',
  '伝説の鼓動':                               'S3a',
  '仰天のボルテッカー':                       'S4',
  'シャイニースターV':                        'S4a',
  '一撃マスター':                             'S5I',
  '連撃マスター':                             'S5R',
  '双璧のファイター':                         'S5a',
  '漆黒のガイスト':                           'S6K',
  '白銀のランス':                             'S6H',
  'イーブイヒーローズ':                       'S6a',
  'ブルースカイストリーム':                   'S7R',
  '蒼空ストリーム':                           'S7R',
  '摩天パーフェクト':                         'S7D',
  '25th アニバーサリーコレクション':          'S8a',
  'フュージョンアーツ':                       'S8',
  'VMAXクライマックス':                       'S8b',
  'スターバース':                             'S9',
  'バトルリージョン':                         'S9a',
  'タイムゲイザー':                           'S10D',
  'スペースジャグラー':                       'S10P',
  'ダークファンタズマ':                       'S10a',
  'Pokémon GO':                               'S10b',
  'トリプレットビート':                       'S11',
  '白熱のアルカナ':                           'S11a',
  'パラダイムトリガー':                       'S12',
  'VSTARユニバース':                          'S12a',
  // SV era
  'スカーレットex':                           'SV1S',
  'バイオレットex':                           'SV1V',
  'トリプレットビート (SV)':                  'SV1a',
  'ポケモンカード151':                        'SV2a',
  'クレイバースト':                           'SV2D',
  'スノーハザード':                           'SV2P',
  '黒炎の支配者':                             'SV3',
  'レイジングサーフ (SV3a)':                  'SV3a',
  '古代の咆哮':                               'SV4K',
  '未来の一閃':                               'SV4M',
  'レイジングサーフ':                         'SV4a',
  'クリムゾンヘイズ':                         'SV5a',
  'サイバージャッジ':                         'SV5M',
  'ワイルドフォース':                         'SV5K',
  '変幻の仮面':                               'SV6',
  'ナイトワンダラー':                         'SV6a',
  'ステラミラクル':                           'SV7',
  '楽園ドラゴーナ':                           'SV7a',
  '超電ブレイカー':                           'SV8',
  'テラスタルフェスex':                       'SV8a',
  'バトルパートナーズ':                       'SV9',
  '熱風のアリーナ':                           'SV9a',
  'ロケット団の栄光':                         'SV10',
  'ブラックボルト':                           'SV11B',
  'ホワイトフレア':                           'SV11W',
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchTcgdexSetCards(setCode) {
  await sleep(300)
  try {
    const res = await fetch(`https://api.tcgdex.net/v2/ja/sets/${setCode}`)
    if (!res.ok) return null
    const data = await res.json()
    return data.cards ?? []
  } catch { return null }
}

async function main() {
  const dbUrl = resolveDatabaseUrl()
  const pool = new pg.Pool({ connectionString: dbUrl })
  const client = await pool.connect()

  const report = { setCodeUpdates: 0, cardNumberUpdates: 0, skippedSets: [], errors: [] }

  try {
    // ──────────────────────────────────────────────
    // STEP 1: cards.set_code を set_name → コードで補完
    // ──────────────────────────────────────────────
    console.log('\n=== STEP 1: set_code 補完 ===')

    await client.query('BEGIN')
    let step1Count = 0

    for (const [setName, setCode] of Object.entries(SET_NAME_TO_CODE)) {
      const res = await client.query(
        `UPDATE cards SET set_code = $1
         WHERE (set_code IS NULL OR set_code = '')
           AND (set_name = $2 OR set_name ILIKE $2)`,
        [setCode, setName]
      )
      if (res.rowCount > 0) {
        console.log(`  ${setName} → ${setCode}: ${res.rowCount}件`)
        step1Count += res.rowCount
      }
    }

    await client.query('COMMIT')
    report.setCodeUpdates = step1Count
    console.log(`\nSTEP 1 完了: ${step1Count} 件の set_code を補完`)

    // 残り確認
    const r1 = await client.query(`SELECT COUNT(*) FROM cards WHERE set_code IS NULL OR set_code = ''`)
    console.log(`cards.set_code NULL 残り: ${r1.rows[0].count} 件`)

    // ──────────────────────────────────────────────
    // STEP 2: TCGdex で card_number を補完
    // ──────────────────────────────────────────────
    console.log('\n=== STEP 2: card_number 補完（TCGdex API） ===')

    // 補完対象: set_code があるのに card_number が空のカード
    const { rows: targets } = await client.query(`
      SELECT id, name, set_code, card_number
      FROM cards
      WHERE set_code IS NOT NULL AND set_code != ''
        AND (card_number IS NULL OR card_number = '')
      ORDER BY set_code, name
    `)
    console.log(`card_number 補完対象: ${targets.length} 件`)

    // セット別にまとめる
    const bySet = new Map()
    for (const row of targets) {
      if (!bySet.has(row.set_code)) bySet.set(row.set_code, [])
      bySet.get(row.set_code).push(row)
    }
    console.log(`対象セット数: ${bySet.size}`)

    let step2Count = 0
    let step2Skipped = 0

    await client.query('BEGIN')

    for (const [setCode, cards] of bySet) {
      process.stdout.write(`  ${setCode} (${cards.length}件) ... `)
      const setCards = await fetchTcgdexSetCards(setCode)

      if (!setCards || setCards.length === 0) {
        console.log('データなし')
        report.skippedSets.push({ setCode, count: cards.length, reason: 'empty' })
        step2Skipped += cards.length
        continue
      }

      // TCGdex カード名 → localId (card_number) のマップ
      const nameToId = new Map()
      for (const c of setCards) {
        if (c.name && c.localId) {
          nameToId.set(c.name.trim(), c.localId)
          // 正規化: 末尾スペース除去
          nameToId.set(c.name.trim().toLowerCase(), c.localId)
        }
      }

      let setUpdated = 0
      for (const card of cards) {
        const cardName = card.name?.trim() ?? ''
        const localId = nameToId.get(cardName) ?? nameToId.get(cardName.toLowerCase())
        if (localId) {
          await client.query(
            `UPDATE cards SET card_number = $1 WHERE id = $2`,
            [localId, card.id]
          )
          setUpdated++
          step2Count++
        }
      }

      if (setUpdated < cards.length) {
        report.skippedSets.push({ setCode, count: cards.length - setUpdated, reason: 'name_mismatch' })
        step2Skipped += cards.length - setUpdated
      }
      console.log(`${setUpdated}/${cards.length} 件更新`)
    }

    await client.query('COMMIT')
    report.cardNumberUpdates = step2Count
    console.log(`\nSTEP 2 完了: ${step2Count} 件の card_number を補完 / スキップ ${step2Skipped} 件`)

    // ──────────────────────────────────────────────
    // 結果確認
    // ──────────────────────────────────────────────
    console.log('\n=== 最終確認 ===')
    const [ra, rb, rc] = await Promise.all([
      client.query(`SELECT COUNT(*) FROM cards WHERE set_code IS NULL OR set_code = ''`),
      client.query(`SELECT COUNT(*) FROM cards WHERE card_number IS NULL OR card_number = ''`),
      client.query(`SELECT COUNT(*) FROM cards`),
    ])
    console.log(`cards 総件数: ${rc.rows[0].count}`)
    console.log(`set_code NULL/空: ${ra.rows[0].count}`)
    console.log(`card_number NULL/空: ${rb.rows[0].count}`)

    // レポート出力
    const now = new Date().toISOString()
    const reportPath = path.join(__dirname, '..', 'fill_set_code_report.md')
    let md = `# set_code / card_number 補完レポート\n\n生成日時: ${now}\n\n`
    md += `## 結果\n\n| 項目 | 件数 |\n|------|------|\n`
    md += `| set_code 補完 | ${report.setCodeUpdates} |\n`
    md += `| card_number 補完 | ${report.cardNumberUpdates} |\n\n`
    md += `## card_number 補完できなかったセット\n\n| set_code | 件数 | 理由 |\n|---------|------|------|\n`
    for (const s of report.skippedSets) {
      md += `| ${s.setCode} | ${s.count} | ${s.reason} |\n`
    }
    await fs.writeFile(reportPath, md, 'utf8')
    console.log('\nレポート: fill_set_code_report.md')

  } catch (err) {
    try { await client.query('ROLLBACK') } catch {}
    console.error('失敗:', err)
    process.exitCode = 1
  } finally {
    client.release()
    await pool.end()
  }
}

main()
