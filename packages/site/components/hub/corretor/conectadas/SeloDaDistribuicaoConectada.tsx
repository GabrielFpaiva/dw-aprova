'use client'

import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import {
	CAMINHO_DA_DISTRIBUICAO,
	CAMINHO_DA_PAUSA,
	type DistribuicaoLida,
	type OpcaoDaPausa,
} from '@/lib/hub/distribuicao'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { SeloDaDistribuicao } from '../SeloDaDistribuicao'

/**
 * O selo da barra ligado à API: lê `GET /distribuicao` (leitura viva: a pausa automática e a da gerente aparecem sem
 * F5) e manda a escolha por `PUT /distribuicao/pausa`, com o próprio id. Com a distribuição desligada (a trava de
 * lançamento) ou a leitura falhada, o selo não aparece.
 */
export function SeloDaDistribuicaoConectada({ id }: { id: string }) {
	const leitura = useLeitura<DistribuicaoLida>(CAMINHO_DA_DISTRIBUICAO)
	const [salvando, setSalvando] = useState<OpcaoDaPausa | null>(null)
	const [erro, setErro] = useState<string | undefined>()
	if (leitura.estado !== 'pronta' || !leitura.dados.ligada || !leitura.dados.eu) return null
	const { eu, regras } = leitura.dados

	async function escolher(opcao: OpcaoDaPausa): Promise<boolean> {
		setSalvando(opcao)
		setErro(undefined)
		try {
			await chamarApi(CAMINHO_DA_PAUSA, { metodo: 'PUT', corpo: { ids: [id], opcao } })
			await leitura.recarregar()
			return true
		} catch (e) {
			setErro(mensagemAoSalvar(e))
			return false
		} finally {
			setSalvando(null)
		}
	}

	return (
		<SeloDaDistribuicao
			eu={eu}
			regras={regras}
			agora={new Date()}
			salvando={salvando}
			erro={erro}
			aoEscolher={escolher}
		/>
	)
}
