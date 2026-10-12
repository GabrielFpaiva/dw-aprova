import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

/**
 * Task 52, camada 1: a porta das rotas de escrita do app do cliente (`POST /clientes/identificacao`,
 * `/jornada/credito`, `/documentos/onboarding*`, `/interesses`, `/dispositivos*`).
 *
 * O token do app sai para qualquer CPF válido, e CPF válido se gera com o algoritmo dos dígitos: um laço
 * cria clientes falsos (cada um com lead e auditoria) e lê a jornada de quem já é cliente. O que fecha de
 * verdade é a prova de posse antes do token (camada 3, com a task 29). Até lá não há app chamando estas
 * rotas, e elas ficam fechadas: respondem como rota que não existe, sem chegar ao usecase.
 *
 * Só `APP_DO_CLIENTE_ABERTO=true` abre; ausente ou qualquer outro valor, fechado. Lido a cada requisição,
 * e não no boot, para o teste de rota trocar sem remontar o app; o `src/index.ts` loga o estado no boot.
 * As leituras do app (`GET /jornada`, `/negociacao`, ...) não passam por aqui: sem token novo, não há o que
 * ler.
 */
export function appDoClienteAberto(ambiente: Record<string, string | undefined> = process.env): boolean {
	return ambiente.APP_DO_CLIENTE_ABERTO === 'true'
}

export const portaDoApp = createMiddleware<HonoEnv>(async (c, next) => {
	if (!appDoClienteAberto()) return c.json({ error: 'ROTA_NAO_ENCONTRADA' }, 404)
	await next()
})
