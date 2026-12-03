import { GlobalRegistrator } from '@happy-dom/global-registrator'

/**
 * O React DOM olha se há `document` uma vez só, ao ser importado: sem ele, para de ouvir o `input` dos campos até o
 * fim do processo. E guarda os temporizadores que acha: os de uma janela fechada não disparam mais.
 *
 * O `bun test` roda os arquivos na ordem do disco, que muda de máquina para máquina. Com a `Abertura.test.tsx` antes da
 * `montadas.test.tsx`, os testes com campo falhavam no CI. Aqui, antes de todos, ele é importado com um `document` e
 * com os temporizadores de verdade. A janela sai em seguida: o resto da bateria roda sem ela.
 */
const { setTimeout, clearTimeout, setImmediate, queueMicrotask, performance } = globalThis
GlobalRegistrator.register()
Object.assign(globalThis, { setTimeout, clearTimeout, setImmediate, queueMicrotask, performance })
await import('react-dom/client')
await GlobalRegistrator.unregister()
