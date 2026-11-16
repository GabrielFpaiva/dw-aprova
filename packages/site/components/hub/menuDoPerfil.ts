import { Landmark, ScrollText, Settings, ShieldUser, Target, UserRound } from 'lucide-react'
import type { Perfil } from '@/lib/hub/perfil'
import type { ItemDoMenuDePerfil } from './MenuDePerfil'

/** "Auditoria" (A12) no menu do avatar do Gerente (D02): a trilha não é tarefa do dia, fica fora da navbar. */
export const AUDITORIA: ItemDoMenuDePerfil = {
	rotulo: 'Auditoria',
	href: '/dwhub/auditoria',
	icone: ScrollText,
}

/** "Configurações" (G05, RbIGx): as regras operacionais da imobiliária, que só o Gerente edita. */
export const CONFIGURACOES: ItemDoMenuDePerfil = {
	rotulo: 'Configurações',
	href: '/dwhub/regras',
	icone: Settings,
}

/** "Pedidos do titular" no menu do avatar (G · Menu do perfil, cjkut): fora da navbar, só para quem atende. */
export const PEDIDOS_DO_TITULAR: ItemDoMenuDePerfil = {
	rotulo: 'Pedidos do titular',
	href: '/dwhub/pedidos-do-titular',
	icone: ShieldUser,
}

/**
 * "Meu perfil" (task 92, reunião de 08/10): de todo papel interno. Desde a task 124 é o item de destaque do menu, logo
 * abaixo do cabeçalho, fora do grupo do papel. O pen não desenha o item nem a tela.
 */
export const MEU_PERFIL: ItemDoMenuDePerfil = {
	rotulo: 'Meu perfil',
	href: '/dwhub/perfil',
	icone: UserRound,
}

/**
 * "Financeiro" (task 69): a fila do pós-conformidade, que o Gerente registra ao lado do financeiro. No
 * menu do avatar, e não na navbar: é tarefa de fechamento, não do dia, como a auditoria; e a navbar do
 * Gerente é a do pen em todas as telas dele. O pen não desenha o item (fica para a task 36).
 */
export const FINANCEIRO: ItemDoMenuDePerfil = {
	rotulo: 'Financeiro',
	href: '/dwhub/financeiro',
	icone: Landmark,
}

/**
 * "Metas e desempenho" (task 73): a meta de vendas de cada corretor no mês e o realizado. No avatar pelo
 * mesmo motivo do Financeiro: a navbar do Gerente é a do pen. O pen não desenha o item.
 */
export const DESEMPENHO: ItemDoMenuDePerfil = {
	rotulo: 'Metas e desempenho',
	href: '/dwhub/desempenho',
	icone: Target,
}

/**
 * O grupo "Imobiliária" do menu do avatar do Gerente (task 124), na ordem da D02 (Vnnm7), mais o Financeiro e as
 * Metas. Quem atende o titular é só ele.
 */
export const ITENS_DO_GERENTE: ItemDoMenuDePerfil[] = [
	AUDITORIA,
	FINANCEIRO,
	DESEMPENHO,
	CONFIGURACOES,
	PEDIDOS_DO_TITULAR,
]

/**
 * O grupo "Imobiliária" do papel, no menu do avatar: só o Gerente tem. O "Meu perfil" fica fora, em destaque, e os
 * "Alertas por e-mail" viraram seção dele (task 124).
 */
export function itensDoMenuDePerfil(papel: Perfil['papel']): ItemDoMenuDePerfil[] {
	return papel === 'GERENTE' ? ITENS_DO_GERENTE : []
}

/** Quanto a folha do menu (no celular) desce arrastada até fechar: a régua da alça da gaveta. */
const ARRASTE_QUE_FECHA = 80

/** A folha arrastada `deslocamento` px para baixo (negativo é para cima) fecha ao soltar? */
export function arrasteFechaAFolha(deslocamento: number): boolean {
	return deslocamento >= ARRASTE_QUE_FECHA
}
