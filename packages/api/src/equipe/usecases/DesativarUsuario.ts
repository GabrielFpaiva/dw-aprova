import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
import { carregaCarteira } from '@equipe/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	CarteiraDoCorretor,
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	TriagensDelegadas,
	UsuarioRepository,
} from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { transferirCarteira } from './TransferirCarteira'

export const DesativarUsuarioInputSchema = z.object({
	id: z.uuid(),
	/** Um endpoint só para os dois sentidos: a tela A11 tem um interruptor, não dois botões. */
	ativo: BooleanoSchema,
	/**
	 * Para quem vai a carteira do corretor que sai (fase 2B), ou os processos abertos do
	 * correspondente que sai (anexo B, item 43). Obrigatório quando ele ainda atende alguém: nenhuma
	 * carteira e nenhum processo ficam presos a uma conta inativa.
	 */
	destinoId: z.uuid().optional(),
})

export const DesativarUsuarioOutputSchema = z.object({
	id: z.string(),
	ativo: z.boolean(),
})

/**
 * Recusa deixar a equipe sem quem a administre.
 *
 * A contagem trava as linhas antes de contar. Sem o lock, dois Gerentes saindo ao
 * mesmo tempo leem "somos dois", os dois passam, e o sistema fica sem nenhum — ninguém para
 * convidar, trocar papel ou redistribuir, e sem caminho de volta pela própria API.
 *
 * Mora aqui, e é chamada também por `EditarPermissoes`, porque rebaixar o último
 * Gerente produz exatamente o mesmo estado que desativá-lo. Duas cópias desta regra é
 * como uma delas acaba mais permissiva que a outra.
 */
export async function garantirQueNaoEOUltimoGerente(
	usuarios: UsuarioRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<void> {
	if (alvo.papel !== Papel.GERENTE || !alvo.ativo) return

	const ativos = await usuarios.travarGerentesAtivos(transaction)
	if (ativos.length <= 1) {
		throw new BaseError<ApplicationErrors>('ULTIMO_GERENTE')
	}
}

/**
 * A triagem de lead delegada ao correspondente que sai ou deixa de sê-lo volta ao Gerente (task 62), sem
 * pedir destino: o Gerente a delega de novo na A02, se quiser. Mora aqui pelo mesmo motivo de
 * `garantirQueNaoEOUltimoGerente`: `EditarPermissoes` produz o mesmo estado.
 */
export async function devolverTriagens(
	triagens: TriagensDelegadas,
	alvo: Usuario,
	transaction: Transaction,
): Promise<string[]> {
	if (alvo.papel !== Papel.CORRESPONDENTE) return []
	return triagens.devolverAoGerente(alvo.id.value, transaction)
}

/**
 * As pré-análises abertas do correspondente que sai ou deixa de sê-lo ficam sem correspondente (task 106.5, E-11), e
 * voltam os clientes delas, para a trilha (E-12) e o aviso aos Gerentes (E-3b: o Gerente atribui à mão). Indisponível
 * não passa por aqui. Quem chama já travou a linha do `usuario` (E-9: `usuario` antes de `pre_analise`). Mora aqui
 * pelo mesmo motivo de `devolverTriagens`.
 */
export async function orfanarPreAnalises(
	preAnalises: PreAnaliseRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<string[]> {
	if (alvo.papel !== Papel.CORRESPONDENTE) return []
	return (await preAnalises.orfanarAbertasDe(alvo.id.value, transaction)).map(pa => pa.clienteId.value)
}

@injectable()
export class DesativarUsuario extends Handler<
	typeof DesativarUsuarioInputSchema,
	typeof DesativarUsuarioOutputSchema
> {
	readonly name = 'desativar_usuario'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DesativarUsuarioInputSchema
	readonly outputSchema = DesativarUsuarioOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
		private readonly processos: ProcessosDoCorrespondente,
		private readonly redistribuicoes: RedistribuicaoRepository,
		private readonly triagens: TriagensDelegadas,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * A si mesmo é verificado antes de tudo, e independe de ser o último: um
			 * administrador que se desativa fica trancado do lado de fora e precisa de outra
			 * pessoa para voltar. Desativar é sobre outra pessoa — sair é assunto de quem fica.
			 */
			if (!input.ativo && input.id === ctx.usuario!.id) {
				throw new BaseError<ApplicationErrors>('NAO_PODE_DESATIVAR_A_SI_MESMO')
			}

			/**
			 * Travado: a saída ou a troca de papel espera uma transferência em andamento, e vê a carteira.
			 * Com destino, as duas linhas na ordem do id, a mesma de `transferirCarteira` (review da #83):
			 * travar quem sai antes, e o destino só dentro da transferência, deixaria esta saída e uma
			 * transferência do destino para quem sai se esperando em círculo.
			 */
			const ordem =
				!input.ativo && input.destinoId ? [...new Set([input.id, input.destinoId])].sort() : [input.id]
			let alvo: Usuario | null = null
			for (const id of ordem) {
				const travado = await this.usuarioRepository.findByIdTravado(id, transaction)
				if (id === input.id) alvo = travado
			}
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			let levouPara: { destinoId: string; destinoNome: string; processoIds?: string[] } | null = null
			let triagensDevolvidas: string[] = []
			let preAnalisesOrfas: string[] = []
			if (input.ativo) {
				// a reativação não puxa as órfãs: quem as atribui é o Gerente (E-3b)
				alvo.reativar()
			} else {
				await garantirQueNaoEOUltimoGerente(this.usuarioRepository, alvo, transaction)
				levouPara =
					(await this.levarACarteira(alvo, input.destinoId, transaction)) ??
					(await this.levarOsProcessos(alvo, input.destinoId, ctx, transaction))
				triagensDevolvidas = await devolverTriagens(this.triagens, alvo, transaction)
				preAnalisesOrfas = await orfanarPreAnalises(this.preAnalises, alvo, transaction)
				alvo.desativar()
			}

			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: {
					ativo: alvo.ativo,
					...levouPara,
					...(triagensDevolvidas.length > 0 ? { triagensDevolvidas } : {}),
					...(preAnalisesOrfas.length > 0 ? { preAnalisesOrfas } : {}),
				},
			})

			return { id: alvo.id.value, ativo: alvo.ativo }
		})
	}

	/**
	 * O corretor, ou a gerente, que ainda atende alguém só sai passando a carteira, na mesma transação. Devolve o
	 * destino quando houve transferência — é o que a auditoria da desativação registra.
	 */
	private async levarACarteira(
		alvo: Usuario,
		destinoId: string | undefined,
		transaction: Transaction,
	): Promise<{ destinoId: string; destinoNome: string } | null> {
		if (!carregaCarteira(alvo.papel)) return null
		if ((await this.carteira.tamanho(alvo.id.value, transaction)) === 0) return null
		if (!destinoId) throw new BaseError<ApplicationErrors>('CARTEIRA_SEM_DESTINO')
		const { destinoNome } = await transferirCarteira(
			this.usuarioRepository,
			this.carteira,
			alvo.id.value,
			destinoId,
			transaction,
		)
		return { destinoId, destinoNome }
	}

	/**
	 * O correspondente com processo aberto só sai passando todos a outro correspondente ativo, na
	 * mesma transação, como a `RedistribuirProcessos` faz: o mesmo `transferir` e o mesmo rastro em
	 * `redistribuicao`, que é o que a carga lê. Sem isso os processos ficavam presos a uma conta
	 * inativa, fora de toda fila (anexo B, item 43). O destino já está travado (a `ordem` acima).
	 */
	private async levarOsProcessos(
		alvo: Usuario,
		destinoId: string | undefined,
		ctx: ExecutionContext,
		transaction: Transaction,
	): Promise<{ destinoId: string; destinoNome: string; processoIds: string[] } | null> {
		if (alvo.papel !== Papel.CORRESPONDENTE) return null
		const processoIds = await this.processos.listarAbertosDe(alvo.id.value, transaction)
		if (processoIds.length === 0) return null
		if (!destinoId) throw new BaseError<ApplicationErrors>('PROCESSOS_SEM_DESTINO')
		const destino = await this.usuarioRepository.findById(destinoId, transaction)
		if (!destino) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
		if (destino.papel !== Papel.CORRESPONDENTE || !destino.ativo || destino.id.value === alvo.id.value) {
			throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', {
				papel: destino.papel,
				ativo: destino.ativo,
			})
		}
		// pela origem, como o "Redistribuir" da linha: só o que ainda é dela (review da #256)
		const movimentos = await this.processos.transferirDaOrigem(alvo.id.value, destinoId, transaction)
		await this.redistribuicoes.registrar(
			movimentos.map(m => ({
				processoId: m.processoId,
				origemId: m.origemId,
				destinoId,
				movidoPor: ctx.usuario!.id,
			})),
			transaction,
		)
		return { destinoId, destinoNome: destino.nome, processoIds: movimentos.map(m => m.processoId) }
	}
}
