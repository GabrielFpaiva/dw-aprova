import type { HonoEnv } from '@shared/http/HonoEnv'
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { createMiddleware } from 'hono/factory'
import { container } from 'tsyringe-neo'

/**
 * Confere o aviso da Didit antes do usecase: o `X-Signature` é o HMAC-SHA256 dos bytes exatos do corpo, então o
 * corpo é lido cru aqui, antes do parse do `Router` (o Hono guarda o corpo lido, e o `json()` de depois o reaproveita).
 * Sem a Didit configurada, a rota não existe. O aviso assinado de outro tipo (sem sessão ou sem evento) responde 200
 * aqui mesmo, senão a Didit repete (revisão do plano, J7).
 */
export const avisoDaDidit = createMiddleware<HonoEnv>(async (c, next) => {
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	const provaDeVida = container.resolve(ProvaDeVidaProvider as any) as ProvaDeVidaProvider
	if (!provaDeVida.configurado) return c.json({ error: 'ROTA_NAO_ENCONTRADA' }, 404)
	const corpo = await c.req.text()
	const aviso = provaDeVida.conferirAviso(
		corpo,
		{ assinatura: c.req.header('x-signature') ?? null, horario: c.req.header('x-timestamp') ?? null },
		new Date(),
	)
	if (!aviso) return c.json({ error: 'AVISO_INVALIDO' }, 401)
	if (aviso.tipo === 'OUTRO') return c.json({ recebido: true }, 200)
	await next()
})
