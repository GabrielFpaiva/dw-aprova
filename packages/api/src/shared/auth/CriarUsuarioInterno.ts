import { auth } from './Auth'
import type { Papel } from './Papel'

export interface NovoUsuarioInterno {
	nome: string
	email: string
	senha: string
	papel: Papel
	codigoCorretor?: string
}

/**
 * Cria uma conta do Hub sem passar pelo cadastro público.
 *
 * O Hub não tem autocadastro: `disableSignUp` está ligado e o acesso nasce de um convite
 * da administração. Esta função é o caminho por onde isso acontece — hoje serve ao seed do
 * primeiro administrador e aos testes, e vira o usecase de convite quando o agregado de
 * equipe existir.
 *
 * O papel é escrito aqui, no servidor, e não vem de entrada do usuário: o campo está
 * declarado com `input: false` justamente para ninguém escolher o próprio perfil.
 */
export async function criarUsuarioInterno(dados: NovoUsuarioInterno): Promise<{ id: string }> {
	const ctx = await auth.$context

	const usuario = await ctx.internalAdapter.createUser({
		name: dados.nome,
		email: dados.email,
		emailVerified: true,
		papel: dados.papel,
		codigoCorretor: dados.codigoCorretor ?? null,
	})

	await ctx.internalAdapter.createAccount({
		userId: usuario.id,
		providerId: 'credential',
		accountId: usuario.id,
		password: await ctx.password.hash(dados.senha),
	})

	return { id: usuario.id }
}
