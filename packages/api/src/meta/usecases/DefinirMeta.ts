// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { UsuarioRepository } from '@equipe/repositories'
import { MetaDeVenda, QUANTIDADE_DA_META } from '@meta/entities'
import type { ApplicationErrors, DomainErrors } from '@meta/errors'
import { Mes } from '@meta/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { MetaDeVendaRepository } from '@meta/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirMetaInputSchema = z.object({
	corretorId: z.uuid(),
	mes: z.string().refine(Mes.ehValido, 'mês no formato AAAA-MM'),
	/** Nulo tira a meta do mês. */
	quantidade: z.number().int().min(QUANTIDADE_DA_META.minimo).max(QUANTIDADE_DA_META.maximo).nullable(),
})

export const DefinirMetaOutputSchema = z.object({
	corretorId: z.string(),
	mes: z.string(),
	quantidade: z.number().nullable(),
})

/**
 * `PUT /metas/:corretorId/:mes` — o Gerente define, muda ou tira a meta de vendas de um corretor
 * num mês (decisão 12 da supertask de 29/09, task 73). Do mês corrente de Fortaleza em diante: o
 * que já acabou fica como estava (`META_DE_MES_ENCERRADO`).
 *
 * O corretor é lido com `for share`: uma desativação em voo termina antes, e a meta não nasce para
 * quem acabou de sair. Tirar a meta de um desativado pode; dar, não.
 *
 * Repetir o que já está gravado é `META_SEM_MUDANCA` (422), como o Salvar sem mudança da G05: toda
 * escrita deixa evento, e o diálogo do Hub fecha sem chamar quando nada mudou.
 */
@injectable()
export class DefinirMeta extends Handler<typeof DefinirMetaInputSchema, typeof DefinirMetaOutputSchema> {
	readonly name = 'definir_meta'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DefinirMetaInputSchema
	readonly outputSchema = DefinirMetaOutputSchema

	constructor(
		private readonly usuarios: UsuarioRepository,
		private readonly metas: MetaDeVendaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const gerente = ctx.usuario as AuthenticatedUser
		const mes = Mes.de(input.mes)
		const agora = new Date()
		const saida = { corretorId: input.corretorId, mes: mes.texto, quantidade: input.quantidade }

		return this.withTransaction(ctx, async tx => {
			const pessoa = await this.usuarios.findByIdCompartilhado(input.corretorId, tx)
			if (!pessoa || pessoa.papel !== Papel.CORRETOR) {
				throw new BaseError<ApplicationErrors>('CORRETOR_NAO_ENCONTRADO', { id: input.corretorId })
			}
			if (!pessoa.ativo && input.quantidade !== null) {
				throw new BaseError<ApplicationErrors>('CORRETOR_INATIVO', { id: input.corretorId })
			}

			const atual = await this.metas.doCorretorNoMes(input.corretorId, mes, tx, true)
			let de: number | null = atual?.quantidade ?? null

			if (input.quantidade === null) {
				if (!atual) throw new BaseError<DomainErrors>('META_SEM_MUDANCA', { mes: mes.texto })
				atual.conferirRemocao(agora)
				await this.metas.remover(atual, tx)
			} else if (atual) {
				de = atual.alterar(input.quantidade, gerente.id, agora).de
				await this.metas.atualizar(atual, tx)
			} else {
				const nova = MetaDeVenda.definir(
					{ corretorId: input.corretorId, mes, quantidade: input.quantidade, por: gerente.id },
					agora,
				)
				// Outro Gerente definiu a primeira meta deste mês entre a leitura e aqui.
				if (!(await this.metas.inserir(nova, tx))) {
					throw new BaseError<ApplicationErrors>('META_ALTERADA_POR_OUTRO', { mes: mes.texto })
				}
			}

			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: input.corretorId,
				clienteId: null,
				dados: { corretorId: input.corretorId, mes: mes.texto, de, para: input.quantidade },
			})
			return saida
		})
	}
}
