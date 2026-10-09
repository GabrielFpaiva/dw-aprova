// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarEquipeInputSchema = PaginaSchema

export const MembroDaEquipeSchema = z.object({
	id: z.string(),
	nome: z.string(),
	email: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
	codigoCorretor: z.string().nullable(),
	/**
	 * Do convite de corretor (task 64); nulo para o corretor de antes da 0051 e para quem não é
	 * corretor agora. O corretor promovido guarda os dados no banco (`Usuario.trocarPapel`), mas a
	 * lista não os mostra fora do papel. O CPF não sai na lista: ninguém o lê por aqui.
	 */
	creci: z.string().nullable(),
	/** De todo papel desde a task 92; nulo para quem ainda não informou. */
	whatsapp: z.string().nullable(),
	ativo: z.boolean(),
	disponivel: z.boolean(),
	/** Processos abertos. Zero para quem não é correspondente — ver a nota abaixo. */
	carga: z.number(),
})

export const ListarEquipeOutputSchema = z.object({
	equipe: z.array(MembroDaEquipeSchema),
	limite: z.number(),
	offset: z.number(),
})

/**
 * A tela A11: quem é a equipe, com papel, situação e carga.
 *
 * A carga é contada aqui, a partir dos processos, e não lida de uma coluna: contador
 * denormalizado divergiria da fonte no primeiro erro de transação, e a divergência
 * apareceria como distribuição injusta que ninguém consegue explicar.
 *
 * Uma consulta só para a página inteira, e não uma por pessoa: `ListarEquipe` é a tela que
 * mais se abre no Hub administrativo, e uma consulta por linha viraria vinte consultas por
 * abertura.
 */
@injectable()
export class ListarEquipe extends Handler<typeof ListarEquipeInputSchema, typeof ListarEquipeOutputSchema> {
	readonly name = 'listar_equipe'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = ListarEquipeInputSchema
	readonly outputSchema = ListarEquipeOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const equipe = await this.usuarioRepository.findMany(input, ctx.tx)

		const correspondentes = equipe
			.filter(pessoa => pessoa.papel === Papel.CORRESPONDENTE)
			.map(pessoa => pessoa.id.value)
		const carga = await this.processos.contarAbertosPorCorrespondente(correspondentes, ctx.tx)

		return {
			limite: input.limite,
			offset: input.offset,
			equipe: equipe.map(pessoa => {
				const dadosDoCorretor = pessoa.papel === Papel.CORRETOR ? pessoa.dadosDoCorretor : null
				return {
					id: pessoa.id.value,
					nome: pessoa.nome,
					email: pessoa.email,
					papel: pessoa.papel as PapelInterno,
					codigoCorretor: pessoa.codigoCorretor?.value ?? null,
					creci: dadosDoCorretor?.creci ?? null,
					whatsapp: pessoa.whatsapp,
					ativo: pessoa.ativo,
					disponivel: pessoa.disponivel,
					/** Zero, e não nulo: a tela mostra um número, e nulo viraria um traço a explicar. */
					carga: carga.get(pessoa.id.value) ?? 0,
				}
			}),
		}
	}
}
