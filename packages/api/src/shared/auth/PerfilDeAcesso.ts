import type { Papel } from './Papel'

/**
 * O que a tabela `usuario` responde sobre alguém que apresentou um token válido.
 *
 * O token diz quem a pessoa é; isto diz se ela ainda pode entrar e com qual papel. São
 * perguntas diferentes: o token é assinado e imutável até expirar, e a tela da equipe
 * precisa que desativar alguém valha na requisição seguinte.
 */
export interface PerfilDeAcesso {
	readonly papel: Papel
	readonly ativo: boolean
}

/**
 * Como o middleware alcança esse dado. É uma função, e não o repositório do agregado, porque
 * `Usuario` ainda não existe — quando existir, a implementação passa para lá e o middleware
 * não muda.
 */
export type BuscarPerfilDeAcesso = (id: string) => Promise<PerfilDeAcesso | null>
