import type { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import type { ProcessoCaixaRepository } from '../repositories'

/**
 * O processo e o cliente dele, pela negociação que a checagem de alcance já carrega: a
 * auditoria precisa do cliente, e o processo não o guarda.
 *
 * O corretor alcança pela negociação, como em `carregarNegociacaoNoAlcance`: a carteira é o corretor
 * dela, e a `TransferirCarteira` leva as negociações ativas junto com os clientes. Toda escrita pede a
 * negociação ativa (`escrita`), então a simulação do corretor (task 66) só age na carteira de hoje.
 */
export async function carregarProcessoDoCliente(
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
			u.papel === Papel.GERENTE ||
			(u.papel === Papel.CORRESPONDENTE && n.correspondenteId?.value === u.id) ||
			(u.papel === Papel.CORRETOR && n.corretorId.value === u.id)
		)
	)
		throw new BaseError('PROCESSO_NAO_ENCONTRADO')
	if (escrita && !n.estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA')
	return { processo: p, clienteId: n.clienteId.value }
}

export async function carregarProcesso(
	processos: ProcessoCaixaRepository,
	negociacoes: NegociacaoRepository,
	id: string,
	ctx: ExecutionContext,
	escrita = false,
) {
	return (await carregarProcessoDoCliente(processos, negociacoes, id, ctx, escrita)).processo
}
