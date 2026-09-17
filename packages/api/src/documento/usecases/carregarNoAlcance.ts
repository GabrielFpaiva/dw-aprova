import type { Documento } from '@documento/entities'
import type { ApplicationErrors } from '@documento/errors'
import { alcanca, type ContextoDoDocumento, type MotivoDeAcesso } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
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
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
): Promise<{ documento: Documento; motivo: MotivoDeAcesso }> {
	const documento = await documentos.findById(id, tx)
	if (!documento) {
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id })
	}

	const negociacao = documento.negociacaoId
		? await negociacoes.findById(documento.negociacaoId.value, tx)
		: null

	const contexto: ContextoDoDocumento = {
		clienteId: documento.clienteId.value,
		negociacaoEncerradaEm: negociacao?.encerradaEm ?? null,
		corretorDaNegociacaoId: negociacao?.corretorId.value ?? null,
		correspondenteDaNegociacaoId: negociacao?.correspondenteId?.value ?? null,
		/**
		 * TODO: sem negociação (documento do onboarding), quem manda é o dono da carteira do
		 * cliente — falta injetar `ClienteRepository` para resolver isso. Nenhum dos dois
		 * usecases desta task lida com documento sem negociação; quando um lidar, resolver
		 * aqui em vez de inventar um segundo caminho de acesso.
		 */
		corretorDaCarteiraId: null,
		// Fixo em `false` até a task da concessão construir o repositório de concessões.
		temConcessaoViva: false,
	}

	const motivo = alcanca(usuario, contexto)

	if (!motivo.alcanca && motivo.porque === 'FORA_DE_ESCOPO') {
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id })
	}

	return { documento, motivo }
}
