import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PG_PORT || 5433)
const DATA_DIR = path.join(__dirname, 'data')

const db = new PGlite(DATA_DIR)
await db.waitReady

const server = new PGLiteSocketServer({
  db,
  port: PORT,
  host: '127.0.0.1',
  maxConnections: 20,
})

await server.start()
console.log(`SignTeach local PostgreSQL (PGlite) listening on 127.0.0.1:${PORT}`)
