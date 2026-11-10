import type { ApplicationErrors } from '@equipe/errors'
import { carregaCarteira } from '@equipe/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	CarteiraDoCorretor,
	ProcessosDoCorrespondente,
	TriagensDelegadas,
	UsuarioRepository,
} from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { PAPEIS_CONVIDAVEIS, PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { devolverTriagens, garantirQueNaoEOUltimoGerente, orfanarPreAnalises } from './DesativarUsuario'

export const EditarPermissoesInputSchema = z.object({
	id: z.uuid(),
	/** O papel novo sai da lista do convite, com o `FINANCEIRO` desde a task 69. */
	papel: z.enum(PAPEIS_CONVIDAVEIS),
})

export const EditarPermissoesOutputSchema = z.object({
	id: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
})

/**
 * Troca o papel de alguém da equipe.
 *
 * O código do corretor não acompanha a troca — não é emitido para quem virou corretor agora,
 * nem retirado de quem deixou de ser. Ele identifica um link que já circula, não um cargo.
 */
@injectable()
export class EditarPermissoes extends Handler<
	typeof EditarPermissoesInputSchema,
	typeof EditarPermissoesOutputSchema
> {
	readonly name = 'editar_permissoes'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = EditarPermissoesInputSchema
	readonly outputSchema = EditarPermissoesOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
		private readonly processos: ProcessosDoCorrespondente,
		private readonly triagens: TriagensDelegadas,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/** Travado: a saída ou a troca de papel espera uma transferência em andamento, e vê a carteira. */
			const alvo = await this.usuarioRepository.findByIdTravado(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			/**
			 * O papel que a pessoa já tem não é troca (spec da 25, review da #255). Conferido com a linha
			 * travada: o diálogo velho (outro Gerente trocou antes) gravava e deixava na trilha um evento com
			 * `de` e `para` iguais.
			 */
			if (alvo.papel === input.papel) {
				throw new BaseError<ApplicationErrors>('PAPEL_SEM_MUDANCA', { papel: alvo.papel })
			}

			/** Rebaixar o último Gerente deixa a casa sem Gerente, igual a desativá-lo. */
			if (input.papel !== Papel.GERENTE) {
				await garantirQueNaoEOUltimoGerente(this.usuarioRepository, alvo, transaction)
			}

			/**
			 * Quem carrega carteira (corretor, e a gerente desde a task 118) não troca de papel com ela, para
			 * nenhum papel: a carteira ficaria com quem não a alcança (plano da fase 2B, decisão 3). O Gerente
			 * transfere antes (`POST /equipe/:id/carteira`).
			 */
			if (carregaCarteira(alvo.papel) && (await this.carteira.tamanho(alvo.id.value, transaction)) > 0) {
				throw new BaseError<ApplicationErrors>('CARTEIRA_NAO_VAZIA')
			}

			/**
			 * O mesmo para o correspondente (task 69): os processos abertos ficavam presos a quem não os
			 * alcança mais — o `FINANCEIRO`, que passou a se dar pela troca, não alcança negociação nenhuma.
			 * Passam antes, pela desativação com destino ou pela redistribuição.
			 */
			if (
				alvo.papel === Papel.CORRESPONDENTE &&
				input.papel !== Papel.CORRESPONDENTE &&
				(await this.processos.listarAbertosDe(alvo.id.value, transaction)).length > 0
			) {
				throw new BaseError<ApplicationErrors>('PROCESSOS_NAO_VAZIOS')
			}

			const de = alvo.papel
			// quem deixa de ser correspondente devolve ao Gerente a triagem delegada (task 62) e deixa as pré-análises
			// abertas dele sem correspondente (task 106.5, E-11), depois da linha dele travada acima (E-9)
			const triagensDevolvidas =
				input.papel === Papel.CORRESPONDENTE ? [] : await devolverTriagens(this.triagens, alvo, transaction)
			const preAnalisesOrfas =
				input.papel === Papel.CORRESPONDENTE
					? []
					: await orfanarPreAnalises(this.preAnalises, alvo, transaction)
			alvo.trocarPapel(input.papel)
			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: {
					de,
					para: alvo.papel,
					...(triagensDevolvidas.length > 0 ? { triagensDevolvidas } : {}),
					...(preAnalisesOrfas.length > 0 ? { preAnalisesOrfas } : {}),
				},
			})

			return { id: alvo.id.value, papel: alvo.papel as PapelInterno }
		})
	}
}
