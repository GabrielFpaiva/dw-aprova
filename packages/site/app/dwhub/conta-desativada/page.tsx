'use client'

import { useEffect, useState } from 'react'
import { sair } from '../../../lib/auth/sair'
import { lerPerfilSemCache, type PerfilSemCache } from '../../../lib/hub/api'
import { ContaDesativada, rumoDoAviso, type SituacaoDoAviso } from './ContaDesativada'

/**
 * O aviso da conta desativada (task 106.9). O Hub manda para cá quem recebe o 403 `CONTA_DESATIVADA`
 * (`lib/hub/api.ts`), e a tela confere por conta própria, com `lerPerfilSemCache`: pelo `chamarApi`, o
 * 403 que ela mesma recebe a recarregaria sem fim. Reativada, vai ao Hub; sem sessão, ao login; e só
 * fica aqui quem a API diz que está desativado.
 *
 * `location.replace`, como no "Sair" (`lib/auth/sair.ts`): a página recarrega, e voltar não traz o aviso.
 */
export default function ContaDesativadaPage() {
	const [situacao, setSituacao] = useState<SituacaoDoAviso>('carregando')
	const [email, setEmail] = useState<string | null>(null)
	const [tentativa, setTentativa] = useState(0)
	const [saindo, setSaindo] = useState(false)

	// biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho do "Tentar de novo"
	useEffect(() => {
		let cancelado = false
		lerPerfilSemCache()
			// ela não rejeita (a falha vem como `tipo: 'falha'`), mas a tela não pode ficar no "Carregando…"
			.catch((): PerfilSemCache<unknown> => ({ tipo: 'falha', email: null }))
			.then(lido => {
				if (cancelado) return
				const rumo = rumoDoAviso(lido)
				if ('ir' in rumo) {
					window.location.replace(rumo.ir)
					return
				}
				setEmail(rumo.email)
				setSituacao(rumo.mostrar)
			})
		return () => {
			cancelado = true
		}
	}, [tentativa])

	function aoSair() {
		if (saindo) return
		setSaindo(true)
		void sair()
	}

	function aoTentarDeNovo() {
		setSituacao('carregando')
		setTentativa(t => t + 1)
	}

	return (
		<ContaDesativada
			situacao={situacao}
			email={email}
			saindo={saindo}
			aoSair={aoSair}
			aoTentarDeNovo={aoTentarDeNovo}
		/>
	)
}
