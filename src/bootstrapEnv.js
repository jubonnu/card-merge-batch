import { config } from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))

/** package.json があるディレクトリ直下の .env を必ず読む（cwd に依存しない） */
config({ path: path.join(dir, '..', '.env') })
