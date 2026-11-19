import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { CanalDoCodigo } from '@identificacao/enums'
import type { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
import { codigoDeRevisao, ENVIOS_POR_CPF_POR_HORA, gerarCodigo, mascararEmail } from '@identificacao/objects'
import type { DesafioRepository } from '@identificacao/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

export const CodigoEnviadoSchema = z.object({
	situacao: z.literal('CODIGO_ENVIADO'),
	desafioId: z.string(),
	destino: z.string(),
})

/** O que sai depois do commit: o código em claro vive só aqui, em memória, até a entrega. */
export interface EntregaDoCodigo {
	canal: CanalDoCodigo
	destino: string
	codigo: string
}

/** Quanto a entrega espera o provedor antes de desistir: a requisição pública não fica pendurada nele. */
export const PRAZO_DA_ENTREGA_MS = 10_000

/**
 * Dentro da transação: a trava dos envios do CPF, os 3 por hora, o código novo, o hash salvo e o envio registrado.
 * O e-mail não sai aqui (review do Codex na #269): esperar o provedor com a transação aberta segurava a conexão e
 * as travas, e o e-mail entregue antes de um rollback levava um código que nunca verificaria. Quem chama entrega
 * com `entregarCodigo`, depois do commit.
 */
export async function prepararEnvioDoCodigo(
	desafio: DesafioDeIdentificacao,
	desafios: DesafioRepository,
	agora: Date,
	tx: Transaction,
): Promise<{ resposta: z.infer<typeof CodigoEnviadoSchema>; entrega: EntregaDoCodigo }> {
	await desafios.travarEnviosDoCpf(desafio.cpfHash, tx)
	const envios = await desafios.enviosDesde(desafio.cpfHash, new Date(agora.getTime() - 60 * 60_000), tx)
	if (envios >= ENVIOS_POR_CPF_POR_HORA) throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
	const codigo = codigoDeRevisao(desafio.cpfHash) ?? gerarCodigo()
	desafio.enviarCodigo(codigo, agora)
	await desafios.save(desafio, tx)
	await desafios.registrarEnvio(desafio, agora, tx)
	const destino = desafio.destino as string
	return {
		resposta: { situacao: 'CODIGO_ENVIADO', desafioId: desafio.id.value, destino: mascararEmail(destino) },
		entrega: { canal: desafio.canal, destino, codigo },
	}
}

/**
 * Depois do commit, com prazo. Falhou: `ENVIO_INDISPONIVEL`, e o envio já contou nos 3 por hora (é o preço de não
 * prender a transação no provedor). O log não leva o destino nem o código.
 */
export async function entregarCodigo(
	envio: EnvioDeCodigo,
	entrega: EntregaDoCodigo,
	prazoMs = PRAZO_DA_ENTREGA_MS,
): Promise<void> {
	let relogio: ReturnType<typeof setTimeout> | undefined
	const prazo = new Promise<never>((_, rejeitar) => {
		relogio = setTimeout(() => rejeitar(new Error('prazo da entrega do código esgotado')), prazoMs)
	})
	try {
		await Promise.race([envio.enviar(entrega.canal, entrega.destino, entrega.codigo), prazo])
	} catch (erro) {
		console.error(`[api] código do app não entregue: ${erroParaOLog(erro)}`)
		throw new BaseError<ApplicationErrors>('ENVIO_INDISPONIVEL')
	} finally {
		clearTimeout(relogio)
	}
}
