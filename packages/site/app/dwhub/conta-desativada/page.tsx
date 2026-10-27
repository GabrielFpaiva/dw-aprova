'use client'

import { useEffect, useRef, useState } from 'react'
import { obterClienteAuth } from '../../../lib/auth/cliente'
import { destinoDaBusca } from '../../../lib/auth/destino'
import { sair } from '../../../lib/auth/sair'
import { lerPerfilSemCache } from '../../../lib/hub/api'
import { limparModo } from '../../../lib/hub/modo'
import {
	type AcaoDoAviso,
	abrirAviso,
	ContaDesativada,
	focaNoTitulo,
	type SituacaoDoAviso,
	saidaDoAviso,
} from './ContaDesativada'

/**
 * O aviso da conta desativada (task 106.9). O Hub manda para cá quem recebe o 403 `CONTA_DESATIVADA`
 * (`lib/hub/api.ts`), com a tela de onde a pessoa saiu em `?destino=`, e a tela confere por conta própria,
 * com `lerPerfilSemCache`: pelo `chamarApi`, o 403 que ela mesma recebe a recarregaria sem fim. Reativada,
 * vai ao destino; sem sessão, ao login com o destino; e só fica aqui quem a API diz que está desativado,
 * já com a sessão local encerrada (D-14, `abrirAviso`).
 *
 * `location.replace`, como no "Sair" (`lib/auth/sair.ts`): a página recarrega, e voltar não traz o aviso.
 */
export default function ContaDesativadaPage() {
	const [situacao, setSituacao] = useState<SituacaoDoAviso>('carregando')
	const [email, setEmail] = useState<string | null>(null)
	const [tentativa, setTentativa] = useState(0)
	// "Sair" e "Tentar de novo" passam pela mesma trava: com uma em voo, a outra não age (§3). O ref decide
	// no clique, sem esperar o render; o estado só pinta os botões.
	const emVoo = useRef<AcaoDoAviso | null>(null)
	const [acaoEmVoo, setAcaoEmVoo] = useState<AcaoDoAviso | null>(null)
	const [focarTitulo, setFocarTitulo] = useState(false)

	function travar(acao: AcaoDoAviso | null) {
		emVoo.current = acao
		setAcaoEmVoo(acao)
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho do "Tentar de novo"
	useEffect(() => {
		let cancelado = false
		const destino = destinoDaBusca(window.location.search)
		abrirAviso(destino, {
			ler: () => lerPerfilSemCache(),
			encerrarSessaoLocal: () => {
				// a sessão sai sem o `sair()`: o modo corretor sai junto (task 118, passo 3)
				limparModo()
				return obterClienteAuth().auth.signOut({ scope: 'local' })
			},
		}).then(rumo => {
			// quem já clicou em "Sair" vai ao login: a leitura que chega depois não o leva a outro lugar
			if (cancelado || emVoo.current === 'sair') return
			if ('ir' in rumo) {
				window.location.replace(rumo.ir)
				return
			}
			setEmail(rumo.email)
			setSituacao(rumo.mostrar)
			// o "Tentar de novo" que volta com a conta desativada some com o foco: ele vai ao título
			setFocarTitulo(focaNoTitulo(emVoo.current, rumo.mostrar))
			travar(null)
		})
		return () => {
			cancelado = true
		}
	}, [tentativa])

	function aoSair() {
		if (emVoo.current) return
		travar('sair')
		// sempre encerra, e leva o destino ao login (`saidaDoAviso`, D-17)
		const { ir } = saidaDoAviso(situacao, destinoDaBusca(window.location.search))
		void sair(ir)
	}

	function aoTentarDeNovo() {
		if (emVoo.current) return
		travar('tentar')
		setTentativa(t => t + 1)
	}

	return (
		<ContaDesativada
			situacao={situacao}
			email={email}
			emVoo={acaoEmVoo}
			aoSair={aoSair}
			aoTentarDeNovo={aoTentarDeNovo}
			focarTitulo={focarTitulo}
		/>
	)
}
