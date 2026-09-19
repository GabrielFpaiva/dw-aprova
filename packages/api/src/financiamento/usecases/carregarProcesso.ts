import type { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import type { ProcessoCaixaRepository } from '../repositories'
export async function carregarProcesso(
	processos: ProcessoCaixaRepository,
	negociacoes: NegociacaoRepository,
	id: string,
	ctx: ExecutionContext,
	escrita = false,
) {
	const p = await processos.findById(id, ctx.tx)
	const n = p ? await negociacoes.findById(p.negociacaoId.value, ctx.tx) : null
	const u = ctx.usuario
	if (
		!p ||
		!n ||
		!u ||
		!(
			u.papel === Papel.ADMIN_GERAL ||
			(u.papel === Papel.CORRESPONDENTE && n.correspondenteId?.value === u.id) ||
			(u.papel === Papel.CORRETOR && n.corretorId.value === u.id)
		)
	)
		throw new BaseError('PROCESSO_NAO_ENCONTRADO')
	if (escrita && !n.estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA')
	return p
}
