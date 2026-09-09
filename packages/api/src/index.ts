import 'reflect-metadata'
import {
	rotasExternas as rotasEstoqueExternas,
	rotasInternas as rotasEstoqueInternas,
} from '@estoque/handlers'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { rotasExternas as rotasJornada } from '@jornada/handlers'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { createApp } from '@shared/http/App'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

registerAll(container, SHARED_REGISTRY.real)
registerAll(container, INSTANCE_REGISTRY.real)
registerAll(container, ESTOQUE_REGISTRY.real)

const origens = process.env.CORS_ORIGINS?.split(',').filter(Boolean)
const app = createApp([rotasJornada, rotasEstoqueExternas, rotasEstoqueInternas], { origens })
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`api ouvindo em http://localhost:${server.port}`)
