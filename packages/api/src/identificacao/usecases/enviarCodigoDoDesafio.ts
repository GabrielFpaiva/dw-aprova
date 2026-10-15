// packages/api/src/identificacao/usecases/enviarCodigoDoDesafio.ts
import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
import { ENVIOS_POR_CPF_POR_HORA, gerarCodigo, mascararEmail } from '@identificacao/objects'
import type { DesafioRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

export const CodigoEnviadoSchema = z.object({
	situacao: z.literal('CODIGO_ENVIADO'),
	desafioId: z.string(),
	destino: z.string(),
})

/** Os 3 envios por CPF por hora, o código novo, o hash salvo, e só então o e-mail. */
export async function enviarCodigoDoDesafio(
	desafio: DesafioDeIdentificacao,
	desafios: DesafioRepository,
	envio: EnvioDeCodigo,
	agora: Date,
	tx: Transaction,
): Promise<z.infer<typeof CodigoEnviadoSchema>> {
	const envios = await desafios.enviosDesde(desafio.cpfHash, new Date(agora.getTime() - 60 * 60_000), tx)
	if (envios >= ENVIOS_POR_CPF_POR_HORA) throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
	const codigo = gerarCodigo()
	desafio.enviarCodigo(codigo, agora)
	await desafios.save(desafio, tx)
	const destino = desafio.destino as string
	await envio.enviar(desafio.canal, destino, codigo)
	return { situacao: 'CODIGO_ENVIADO', desafioId: desafio.id.value, destino: mascararEmail(destino) }
}
