'use client'

import { useCallback, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import {
	avisoDaPausa,
	CAMINHO_DA_DISTRIBUICAO,
	CAMINHO_DA_PAUSA,
	type DistribuicaoLida,
	type OpcaoDaPausa,
} from '@/lib/hub/distribuicao'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { DistribuicaoDaEquipe } from '../DistribuicaoDaEquipe'

/**
 * O desfazer de cada ação: a pausa volta (a pessoa volta a receber); a volta pausa de novo até amanhã. A volta não
 * guarda a hora da pausa de antes: desfazer uma pausa de 1 hora a deixa até amanhã.
 */
const DESFAZ: Record<OpcaoDaPausa, OpcaoDaPausa> = {
	UMA_HORA: 'VOLTAR',
	ATE_AMANHA: 'VOLTAR',
	VOLTAR: 'ATE_AMANHA',
}

/**
 * O painel da distribuição na tela da gerente, ligado à API: lê `GET /distribuicao` e pausa ou volta por
 * `PUT /distribuicao/pausa`, com o aviso e o "Desfazer". Com a distribuição desligada (a trava de lançamento) ou a
 * leitura falhada, o painel não aparece. Solto para mudar de tela (a aba "Corretores" da 130.4) sem levar nada junto.
 */
export function DistribuicaoDaEquipeConectada() {
	const leitura = useLeitura<DistribuicaoLida>(CAMINHO_DA_DISTRIBUICAO)
	const [ocupada, setOcupada] = useState<string | null>(null)
	const [erro, setErro] = useState<string | null>(null)
	const [aviso, setAviso] = useState<{ texto: string; chave: number; desfazer?: () => void } | null>(null)
	const semAviso = useCallback(() => setAviso(null), [])
	if (leitura.estado !== 'pronta' || !leitura.dados.ligada) return null
	const { equipe, regras, agora } = leitura.dados

	async function agir(ids: string[], opcao: OpcaoDaPausa, desfazendo = false): Promise<boolean> {
		const nomes = ids.map(id => equipe.find(p => p.id === id)?.nome ?? 'Corretor')
		setOcupada(ids.length === 1 ? `${ids[0]}:${opcao}` : `lote:${opcao}`)
		setErro(null)
		try {
			await chamarApi(CAMINHO_DA_PAUSA, { metodo: 'PUT', corpo: { ids, opcao } })
			await leitura.recarregar()
			setAviso({
				texto: avisoDaPausa(opcao, nomes),
				chave: Date.now(),
				desfazer: desfazendo ? undefined : () => void agir(ids, DESFAZ[opcao], true),
			})
			return true
		} catch (e) {
			setErro(mensagemAoSalvar(e))
			return false
		} finally {
			setOcupada(null)
		}
	}

	return (
		<>
			<DistribuicaoDaEquipe
				equipe={equipe}
				regras={regras}
				agora={new Date(agora)}
				ocupada={ocupada}
				aoAgir={(ids, opcao) => agir(ids, opcao)}
			/>
			<AvisoFlutuante
				texto={aviso?.texto ?? null}
				chave={aviso?.chave}
				aoSumir={semAviso}
				acao={
					aviso?.desfazer
						? {
								rotulo: 'Desfazer',
								aoClicar: () => {
									const desfazer = aviso.desfazer
									setAviso(null)
									desfazer?.()
								},
							}
						: undefined
				}
			/>
			<ErroFlutuante texto={erro} />
		</>
	)
}
