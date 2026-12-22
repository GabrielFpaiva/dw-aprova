import type { EnvioDoLead } from '@lead/entities'
import { SituacaoDoEnvio } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import type { EnvioDoLeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O aceite ou a recusa que chega depois de a gerente tirar o lead da distribuição (decisão de 22/12, review da #439):
 * o envio acabou na hora em que ela mandou o lead à mão, e o corretor recebe o motivo (`ENVIO_RETIRADO`) em vez do
 * "prazo acabou" de um envio que ele perdeu sozinho. Conferido também no envio que o relógio ainda vê aguardando: o
 * prazo encerrado vale do milissegundo seguinte ao nascimento (`encerrarAntes`), e o aceite no mesmo instante do envio
 * dela não pode passar. Com o lead travado: o envio dela não muda enquanto isto lê.
 */
export async function garantirQueNaoFoiRetirado(
	envio: EnvioDoLead,
	agora: Date,
	envios: EnvioDoLeadRepository,
	tx: Transaction,
): Promise<void> {
	const situacao = envio.situacao(agora)
	if (situacao !== SituacaoDoEnvio.EXPIRADO && situacao !== SituacaoDoEnvio.AGUARDANDO) return
	if (await envios.retiradoPelaGerente(envio, tx)) throw new BaseError<ApplicationErrors>('ENVIO_RETIRADO')
}
