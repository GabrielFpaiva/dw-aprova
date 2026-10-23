// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import type { ApplicationErrors } from '@documento/errors'
import { alcanca, type ContextoDoDocumento, type MotivoDeAcesso } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * Carrega o documento já filtrado pelo alcance de quem pediu, e devolve também o motivo.
 *
 * Seis usecases deste módulo fazem exatamente esta pergunta — carregar o documento, resolver
 * a negociação de onde ele pende, montar o `ContextoDoDocumento` e perguntar a `alcanca` —, e
 * copiar o `if` garantiria que os seis divergissem na primeira mudança de regra. Mora no
 * próprio arquivo, e não pendurada no primeiro consumidor, porque um helper para seis
 * chamadores enterrado dentro de um deles inverte a ordem de leitura.
 *
 * Só `FORA_DE_ESCOPO` vira exceção aqui, e por `DOCUMENTO_NAO_ENCONTRADO`, nunca por um 403 —
 * o mesmo raciocínio do `carregarNoAlcance` de `interesse`: responder "não autorizado"
 * confirmaria a um estranho que aquele documento existe. `PRAZO_EXPIRADO` chega inteiro a
 * quem chamou, porque o tratamento diverge por caso: a listagem da tela B09 mostra a linha
 * com "Pedir ao admin", e o download recusa.
 */
export async function carregarNoAlcance(
	documentos: DocumentoRepository,
	negociacoes: NegociacaoRepository,
	clientes: ClienteRepository,
	acessos: AcessoDocumentoRepository,
	preAnalises: PreAnaliseRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
	bloquear = false,
): Promise<{ documento: Documento; motivo: MotivoDeAcesso; contexto: ContextoDoDocumento }> {
	const documento =
		bloquear && tx ? await documentos.findByIdForUpdate(id, tx) : await documentos.findById(id, tx)
	if (!documento) {
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id })
	}

	/**
	 * Sem negociação, o documento é do onboarding — do cliente que ainda não fechou negócio —
	 * e quem manda é o dono da carteira dele, não o corretor de coisa nenhuma. `cliente.
	 * corretorId` já é essa carteira; não existe uma segunda tabela para isso.
	 */
	const cliente =
		documento.negociacaoId === null ? await clientes.findById(documento.clienteId.value, tx) : null

	const contexto = await contextoDoDocumento(
		negociacoes,
		acessos,
		preAnalises,
		documento,
		cliente?.corretorId?.value ?? null,
		usuario.id,
		tx,
	)
	const motivo = alcanca(usuario, contexto)

	if (!motivo.alcanca && motivo.porque === 'FORA_DE_ESCOPO') {
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id })
	}

	return { documento, motivo, contexto }
}

/**
 * Monta o `ContextoDoDocumento` a partir do documento, buscando a negociação dele quando
 * houver. Existe para `carregarNoAlcance` e `ListarDocumentosDoCliente` pararem de montar o
 * mesmo contexto cada um do seu jeito — a mesma razão por trás de `carregarNoAlcance` existir
 * como função só. `corretorDaCarteiraId` entra pronto, e não é resolvido aqui dentro, porque
 * só quem chama sabe *se* e *como* buscar o cliente: `carregarNoAlcance` busca um só, e só
 * quando não há negociação; `ListarDocumentosDoCliente` já tem o cliente carregado de antes,
 * uma vez para a tela inteira, não uma vez por documento.
 *
 * `usuarioId` é de quem está lendo, não do documento: `temConcessaoViva` é a concessão
 * daquele leitor para aquela negociação — o único papel que a lê é o corretor, em
 * `doCorretor`, mas perguntar aqui é mais barato do que espalhar o `if` de papel para dentro
 * de quem monta o contexto.
 */
export async function contextoDoDocumento(
	negociacoes: NegociacaoRepository,
	acessos: AcessoDocumentoRepository,
	preAnalises: PreAnaliseRepository,
	documento: Documento,
	corretorDaCarteiraId: string | null,
	usuarioId: string,
	tx?: Transaction,
): Promise<ContextoDoDocumento> {
	const negociacao = documento.negociacaoId
		? await negociacoes.findById(documento.negociacaoId.value, tx)
		: null

	/**
	 * Sem negociação, o documento é do corretor e do correspondente da negociação ativa do cliente
	 * (fase 1B). Só se pergunta nesse caso: com negociação, valem os dela, e a leitura a mais seria
	 * desperdício em toda abertura de documento.
	 */
	const ativaDoCliente = documento.negociacaoId
		? null
		: await negociacoes.findAtivaDoCliente(documento.clienteId.value, tx)

	/**
	 * A pré-análise do cliente (task 106.5) só alcança documento do onboarding, e só enquanto aberta: encerrada, ela
	 * guarda o último correspondente (para reabrir com ele), e esse não alcança nada.
	 */
	const preAnalise = documento.negociacaoId
		? null
		: await preAnalises.findDoCliente(documento.clienteId.value, tx)

	const temConcessaoViva = negociacao
		? await acessos.temConcessaoViva(negociacao.id.value, usuarioId, new Date(), tx)
		: false

	return {
		clienteId: documento.clienteId.value,
		acessoDoCorretorAte: negociacao?.acessoCorretorAte ?? null,
		corretorDaNegociacaoId: negociacao?.corretorId.value ?? null,
		correspondenteDaNegociacaoId: negociacao?.correspondenteId?.value ?? null,
		corretorDaCarteiraId,
		corretorDoClienteId: ativaDoCliente?.corretorId.value ?? null,
		correspondenteDoClienteId: ativaDoCliente?.correspondenteId?.value ?? null,
		correspondenteDaPreAnaliseId: preAnalise?.aberta ? preAnalise.correspondenteId : null,
		temConcessaoViva,
	}
}
