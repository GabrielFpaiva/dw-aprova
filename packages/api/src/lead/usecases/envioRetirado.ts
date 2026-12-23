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

/**
 * Tira o lead da distribuição na hora, pela gerente (decisão de 22/12, review da #439): o envio automático que espera o
 * aceite acaba agora (`encerrarAntes`), e para o corretor o lead some da lista, o aceite atrasado recebe
 * `ENVIO_RETIRADO` e a pausa automática não o conta como perdido. Quem chama grava o `{ envioId, corretorId }` devolvido
 * em `dados.retirado` do próprio evento (`enviar_lead`, `forcar_etapa`, `registrar_contato`): é por ele que o retirado se reconhece.
 *
 * Com o lead travado: o aceite não passa no meio (ele trava o lead antes do envio); a recusa trava o envio, e a
 * releitura travada vê a resposta dela. Já respondido ou vencido, não há o que tirar.
 */
export async function retirarEnvioDaDistribuicao(
	ultimo: EnvioDoLead,
	agora: Date,
	envios: EnvioDoLeadRepository,
	tx: Transaction,
): Promise<{ envioId: string; corretorId: string } | null> {
	if (!ultimo.automatico) return null
	const envio = await envios.findByIdTravado(ultimo.id.value, tx)
	if (!envio?.aguardando(agora)) return null
	envio.encerrarAntes(agora)
	await envios.save(envio, tx)
	return { envioId: envio.id.value, corretorId: envio.corretorId.value }
}
