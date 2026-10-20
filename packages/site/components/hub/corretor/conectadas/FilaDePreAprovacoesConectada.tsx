'use client'

import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { type LinhaDaFilaLida, linhasDaFila } from '@/lib/hub/preAprovacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import { NAVBAR_DO_GERENTE } from '../../gerente/navbar'
import { FilaDePreAprovacoes } from '../FilaDePreAprovacoes'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './navbar'
import { useNovoLead } from './useNovoLead'

/** A leitura da fila e do cartão das Visões gerais: a mesma chave, uma ida à API. */
export const CAMINHO_DAS_PRE_APROVACOES = '/pre-aprovacoes'

/**
 * A fila das pré-aprovações (task 29, frente 4) ligada a `GET /pre-aprovacoes`: o corretor vê a carteira dele, o
 * Gerente vê todas (a API recorta).
 */
export function FilaDePreAprovacoesConectada({
	iniciais,
	papel,
}: {
	iniciais: string
	papel: 'CORRETOR' | 'GERENTE'
}) {
	const leitura = useLeitura<{ itens: LinhaDaFilaLida[] }>(CAMINHO_DAS_PRE_APROVACOES)
	const novoLead = useNovoLead(leitura.recarregar)
	const doCorretor = papel === 'CORRETOR'
	if (leitura.estado !== 'pronta')
		return (
			<>
				<EstadoDaTela
					forma={ESQUELETO_DA_TELA.PRE_APROVACOES}
					navbar={{
						...(doCorretor
							? { ...NAVBAR_DO_CORRETOR, acao: acaoNovoLead(novoLead.abrir) }
							: NAVBAR_DO_GERENTE),
						ativa: 'visao-geral',
						iniciais,
					}}
					erro={leitura.estado === 'erro' ? leitura.erro : undefined}
				/>
				{novoLead.dialogo}
			</>
		)
	return (
		<>
			<FilaDePreAprovacoes
				iniciais={iniciais}
				papel={papel}
				linhas={linhasDaFila(leitura.dados.itens)}
				aoNovoLead={doCorretor ? novoLead.abrir : undefined}
			/>
			{novoLead.dialogo}
		</>
	)
}

/**
 * O número do cartão das Visões gerais (P18): os clientes da fila, inclusive os sem corretor para o Gerente (J1). A
 * leitura que falha (ou a API de antes, com 404) dá zero, e o cartão some, sem derrubar a Visão geral.
 */
export function usePreAprovacoesParaRevisar(): number {
	const leitura = useLeitura<{ itens: LinhaDaFilaLida[] }>(CAMINHO_DAS_PRE_APROVACOES, {
		vazioNaFalha: { itens: [] },
	})
	return leitura.estado === 'pronta' ? leitura.dados.itens.length : 0
}
