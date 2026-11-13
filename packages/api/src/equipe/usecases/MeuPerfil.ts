import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth'
import { mascararCpfDoProprio } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const MeuPerfilInputSchema = z.object({})

export const MeuPerfilOutputSchema = z.object({
	id: z.string(),
	nome: z.string(),
	email: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
	ativo: z.boolean(),
	/** Com DDD, só dígitos; nulo para quem ainda não informou (task 92). */
	whatsapp: z.string().nullable(),
	/**
	 * Os dados profissionais (task 124), só de leitura: quem muda é o Gerente. Do corretor com dados (task 64), e nulos
	 * para os outros papéis, pelo papel de verdade: o ex-corretor guarda os dados no banco, e a gerente no modo corretor
	 * não tem CRECI.
	 */
	creci: z.string().nullable(),
	/** Já mascarado (`***.982.247-**`): o CPF completo nunca sai da API. */
	cpf: z.string().nullable(),
	/** A gerente pode entrar no modo corretor (task 118, passo 3): o site só oferece o modo com este campo. */
	podeAtuarComoCorretor: z.boolean(),
	/** A requisição veio no modo corretor: `papel` é então o do modo, e as telas são as do corretor. */
	noModoCorretor: z.boolean(),
})

/**
 * "Quem sou eu": o que o Hub precisa depois do login para montar a barra lateral, e o que a
 * tela 05 precisa para dizer qual é o papel que barrou.
 *
 * Sem `papeis`: qualquer papel interno pode chamar por si mesmo — é o próprio conceito da
 * tela, não uma exceção a ele. `ListarEquipe` continua sendo a única fonte de perfil alheio,
 * e continua do Gerente.
 *
 * A entrada é vazia de propósito: "eu" vem só de `ctx.usuario.id`, nunca de um campo que
 * alguém pudesse preencher com o id de outra pessoa.
 */
@injectable()
export class MeuPerfil extends Handler<typeof MeuPerfilInputSchema, typeof MeuPerfilOutputSchema> {
	readonly name = 'meu_perfil'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = MeuPerfilInputSchema
	readonly outputSchema = MeuPerfilOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// `Handler.autorizar` já garante `ctx.usuario` fora do modo público.
		const usuario = await this.usuarioRepository.findById(ctx.usuario!.id, ctx.tx)
		if (!usuario) {
			throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
		}

		const noModoCorretor = ctx.usuario!.papelReal !== undefined
		const dados = usuario.papel === Papel.CORRETOR ? usuario.dadosDoCorretor : null
		return {
			id: usuario.id.value,
			nome: usuario.nome,
			email: usuario.email,
			papel: (noModoCorretor ? ctx.usuario!.papel : usuario.papel) as PapelInterno,
			ativo: usuario.ativo,
			whatsapp: usuario.whatsapp,
			creci: dados?.creci ?? null,
			cpf: dados ? mascararCpfDoProprio(dados.cpf) : null,
			podeAtuarComoCorretor: usuario.papel === Papel.GERENTE,
			noModoCorretor,
		}
	}
}
