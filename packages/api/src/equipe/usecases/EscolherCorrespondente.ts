import { randomInt } from 'node:crypto'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EscolherCorrespondenteInputSchema = z.object({})

export const EscolherCorrespondenteOutputSchema = z.object({
	correspondenteId: z.string(),
})

export interface RepositoriosDaEscolha {
	usuarios: UsuarioRepository
	processos: ProcessosDoCorrespondente
	preAnalises: PreAnaliseRepository
}

export interface OpcoesDaEscolha {
	/**
	 * A carga de cada candidato (todo id pedido volta no mapa). Sem ela, `cargaDaEscolha`: os processos abertos mais as
	 * pré-análises abertas (task 106.5, E-6).
	 */
	contarCarga?: (ids: string[], tx?: Transaction) => Promise<Map<string, number>>
}

/**
 * A carga que a escolha compara (task 106.5, E-6): as negociações abertas (`contarAbertosPorCorrespondente`) e as
 * pré-análises abertas, cada uma contando 1. Só a escolha soma: as telas que mostram "processos" (disponibilidade,
 * equipe) seguem lendo `contarAbertosPorCorrespondente` sozinho.
 */
export async function cargaDaEscolha(
	repos: Pick<RepositoriosDaEscolha, 'processos' | 'preAnalises'>,
	ids: string[],
	tx?: Transaction,
): Promise<Map<string, number>> {
	const processos = await repos.processos.contarAbertosPorCorrespondente(ids, tx)
	const preAnalises = await repos.preAnalises.contarAbertasPorCorrespondente(ids, tx)
	return new Map(ids.map(id => [id, (processos.get(id) ?? 0) + (preAnalises.get(id) ?? 0)]))
}

/**
 * Quem recebe o próximo processo de financiamento, ou a próxima pré-análise (task 106.5, E-5). `null` quando ninguém
 * está disponível: quem chama decide (a sinalização recusa; a pré-análise fica sem correspondente, E-3b).
 *
 * É função, e não só o `Handler`, porque o envio do cliente escolhe dentro da transação dele, no contexto `publico`
 * sem usuário, onde `Handler.autorizar` lançaria `NAO_AUTENTICADO`. O `Handler` abaixo é a casca dela.
 */
export async function escolherCorrespondente(
	repos: RepositoriosDaEscolha,
	opcoes: OpcoesDaEscolha = {},
	tx?: Transaction,
): Promise<string | null> {
	/** O filtro é do repositório: ativo, disponível e correspondente. Ninguém mais entra. */
	const candidatos = await repos.usuarios.findCorrespondentesDisponiveis(tx)
	if (candidatos.length === 0) return null

	let ids = candidatos.map(pessoa => pessoa.id.value)
	const carga = opcoes.contarCarga ? await opcoes.contarCarga(ids, tx) : await cargaDaEscolha(repos, ids, tx)

	while (ids.length > 0) {
		const menor = Math.min(...ids.map(id => carga.get(id) ?? 0))
		const empatados = ids.filter(id => (carga.get(id) ?? 0) === menor)

		/**
		 * Sorteio, e não o primeiro da lista: com a fila vazia todo mundo empata em zero, e
		 * "o primeiro" seria sempre a mesma pessoa — quem tem o menor id receberia todo
		 * processo novo até acumular um a mais que os outros.
		 *
		 * `randomInt` do `node:crypto` pelo mesmo motivo do código do corretor: distribuição
		 * uniforme de verdade, sem o viés de módulo que `Math.random()` mal usado produz.
		 */
		const escolhido = empatados[randomInt(empatados.length)] as string
		if (await segueNaFila(repos.usuarios, escolhido, tx)) return escolhido
		ids = ids.filter(id => id !== escolhido)
	}
	return null
}

/**
 * Trava o escolhido para leitura (`for share`) até o fim da transação de quem chamou e reconfere,
 * como a `CorretorDoLink`. A saída do correspondente (`DesativarUsuario`) trava a linha dele e
 * passa adiante os processos que já estão gravados: sem esta trava, uma saída que terminasse entre
 * a escolha e a gravação deixava o processo novo com uma conta inativa, fora de toda fila (review
 * das telas do Gerente, item 43). Com ela, a saída espera e leva o processo junto; se a saída chegou
 * antes, o próximo da fila atende.
 *
 * Exportada para a reabertura da pré-análise com o mesmo correspondente (E-4), que lê a linha dele com a mesma trava
 * antes de travar a pré-análise (E-9).
 */
export async function segueNaFila(
	usuarios: UsuarioRepository,
	id: string,
	tx?: Transaction,
): Promise<boolean> {
	const pessoa = tx ? await usuarios.findByIdCompartilhado(id, tx) : await usuarios.findById(id)
	return pessoa?.ativo === true && pessoa.disponivel && pessoa.papel === Papel.CORRESPONDENTE
}

/**
 * A casca de `escolherCorrespondente` para quem chama com sessão.
 *
 * **Não tem rota, e nem por isso é público.** Quem chama é a sinalização "documentação
 * anexada" (`conducao/usecases/SinalizarDocumentacaoAnexada`, fase 1D), passando o `ctx` que
 * recebeu — a atribuição é disparada pela sinalização, não por uma tela de equipe. `papeis` fica
 * indefinido, o que no `Handler` significa "basta estar autenticado": quem sinaliza é o
 * corretor, e é a sinalização que decide se ele podia. Quem escolhe sem sessão (o envio do
 * cliente, a rotina da identidade) chama a função direto.
 *
 * É por isto que a permissão vive no `Handler` e não na rota. Não há rota onde colocá-la.
 */
@injectable()
export class EscolherCorrespondente extends Handler<
	typeof EscolherCorrespondenteInputSchema,
	typeof EscolherCorrespondenteOutputSchema
> {
	readonly name = 'escolher_correspondente'
	/** Só lê e sorteia; quem grava a atribuição — e o evento — é `sinalizar_documentacao_anexada`. */
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = EscolherCorrespondenteInputSchema
	readonly outputSchema = EscolherCorrespondenteOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const correspondenteId = await escolherCorrespondente(
			{ usuarios: this.usuarioRepository, processos: this.processos, preAnalises: this.preAnalises },
			{},
			ctx.tx,
		)
		/**
		 * Estado real, não exceção esquecida. A sinalização recusa e nada muda, e ninguém é
		 * avisado: o corretor tenta de novo quando houver alguém disponível — atribuir a alguém
		 * inativo para "não travar" mandaria o processo para quem não vai olhar para ele.
		 */
		if (correspondenteId === null) {
			throw new BaseError<ApplicationErrors>('SEM_CORRESPONDENTE_DISPONIVEL')
		}
		return { correspondenteId }
	}
}
