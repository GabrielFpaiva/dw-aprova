import 'reflect-metadata'
import { rotasExternas } from '@jornada/handlers'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

registerAll(container, INSTANCE_REGISTRY.real)

const origens = process.env.CORS_ORIGINS?.split(',').filter(Boolean)
const app = createApp([rotasExternas], { origens })
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`api ouvindo em http://localhost:${server.port}`)
