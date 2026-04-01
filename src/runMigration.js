import './bootstrapEnv.js'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { resolveDatabaseUrl } from './resolveDatabaseUrl.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const dbUrl = resolveDatabaseUrl()
  const migrationsDir = path.join(__dirname, '..', 'migrations')
  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort()

  const pool = new pg.Pool({ connectionString: dbUrl })
  try {
    for (const file of files) {
      const migrationPath = path.join(migrationsDir, file)
      const sql = await fs.readFile(migrationPath, 'utf8')
      await pool.query(sql)
      console.log(`[migrate] 適用完了: ${file}`)
    }
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error('[migrate] 失敗:', err)
  process.exitCode = 1
})
