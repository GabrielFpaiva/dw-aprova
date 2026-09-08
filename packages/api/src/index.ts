import 'reflect-metadata'
import { rotasExternas as clienteExterno, rotasInternas as clienteInterno } from '@cliente/handlers'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasExternas } from '@jornada/handlers'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { rotasInternas as leadInterno } from '@lead/handlers'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { createApp } from '@shared/http/App'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

registerAll(container, SHARED_REGISTRY.real)
registerAll(container, INSTANCE_REGISTRY.real)
registerAll(container, CLIENTE_REGISTRY.real)
registerAll(container, LEAD_REGISTRY.real)

const origens = process.env.CORS_ORIGINS?.split(',').filter(Boolean)
const app = createApp([rotasExternas, clienteExterno, clienteInterno, leadInterno], { origens })
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`api ouvindo em http://localhost:${server.port}`)
