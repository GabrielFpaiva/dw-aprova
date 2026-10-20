import type { ClienteRepository } from '@cliente/repositories'
import { exigencias, type Leva, oQueFalta, oQueFaltaAprovar } from '@documento/objects'
import type { DocumentoRepository } from '@documento/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { ApplicationErrors } from '../errors'

/**
 * As levas desta negociação conferidas para o processo seguir (spec da task 105). `ate` é a última leva
 * que a etapa pede: a primeira na análise de crédito e no aceite, as duas no envio ao banco.
 *
 * A ordem é a da recusa, do que se declara ao que se aprova:
 * 1. a renda (a primeira leva depende dela) e, para a segunda leva, o estado civil (a certidão);
 * 2. o que falta anexar, a segunda leva antes da primeira, com os códigos que o site já traduz;
 * 3. o que falta o correspondente aprovar, das levas pedidas.
 *
 * A sinalização não passa por aqui: ela conta o anexado (`oQueFalta`), porque o correspondente só recebe
 * o processo depois dela.
 */
export async function conferirLevas(
	clientes: ClienteRepository,
	documentos: DocumentoRepository,
	{ clienteId, negociacaoId, ate }: { clienteId: string; negociacaoId: string; ate: Leva },
	tx: Transaction,
): Promise<void> {
	// O perfil com trava compartilhada até o commit (review do Codex na #297): a renda ou o estado civil declarados em
	// voo (`FOR UPDATE`) terminam antes, e a régua é a nova. Compartilhada, e não `FOR UPDATE`: não segura quem só cria
	// filho do cliente (a `KEY SHARE` da FK), e quem chama já travou o processo.
	const cliente = await clientes.findByIdCompartilhado(clienteId, tx)
	const perfil = { renda: cliente?.renda?.tipo ?? null, estadoCivil: cliente?.estadoCivil ?? null }
	if (perfil.renda === null) throw new BaseError<ApplicationErrors>('RENDA_NAO_DECLARADA')
	if (ate === 'SEGUNDA' && perfil.estadoCivil === null)
		throw new BaseError<ApplicationErrors>('ESTADO_CIVIL_NAO_DECLARADO')

	const doCliente = await documentos.findDoCliente(clienteId, tx)
	const primeira = exigencias('PRIMEIRA', perfil)
	const segunda = ate === 'SEGUNDA' ? exigencias('SEGUNDA', perfil) : []

	const faltaASegunda = oQueFalta(segunda, doCliente, negociacaoId)
	if (faltaASegunda.length > 0)
		throw new BaseError<ApplicationErrors>('SEGUNDA_LEVA_INCOMPLETA', { faltam: faltaASegunda })
	const faltaAPrimeira = oQueFalta(primeira, doCliente, negociacaoId)
	if (faltaAPrimeira.length > 0)
		throw new BaseError<ApplicationErrors>('DOCUMENTACAO_INCOMPLETA', { faltam: faltaAPrimeira })
	const faltaAprovar = oQueFaltaAprovar([...primeira, ...segunda], doCliente, negociacaoId)
	if (faltaAprovar.length > 0)
		throw new BaseError<ApplicationErrors>('DOCUMENTOS_NAO_APROVADOS', { faltam: faltaAprovar })
}
