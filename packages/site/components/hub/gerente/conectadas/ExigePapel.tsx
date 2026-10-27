'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect } from 'react'
import { comDestino } from '@/lib/auth/destino'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { AreasDoPapel } from '../../areasDoPapel'
import { EstadoSemPerfil } from '../../EstadoDaTela'
import { AREAS_DO_GERENTE } from '../../Navbar'

/**
 * O guard de papel por rota que o layout `(protegido)` deixou para quando houvesse rota com
 * papel mínimo: segue o contrato de `sem-permissao/page.tsx` (`?pagina=…&exigido=…`). A API
 * recusa do mesmo jeito; isto só evita pintar uma tela que vai responder 403.
 *
 * Para o Gerente, põe o menu dele em `AreasDoPapel`: as telas do admin que ele abre desenham o menu do
 * admin, com Negociações e Financiamentos, que ele não abre.
 */
export function ExigePapel({
	papeis,
	pagina,
	children,
}: {
	papeis: Perfil['papel'][]
	pagina: string
	/** O perfil vai junto para as rotas que mais de um papel abre, cada um com a sua tela. */
	children: (iniciais: string, perfil: Perfil) => ReactNode
}) {
	const router = useRouter()
	const { perfil, carregando, erro, iniciais } = usePerfil()
	const permitido = perfil !== null && papeis.includes(perfil.papel)

	useEffect(() => {
		// Falha de rede ao ler o perfil não é falta de permissão: fica na tela, com o "Tentar de novo".
		if (!carregando && !erro && !permitido) {
			// o `destino` é a tela recusada: no modo corretor, o "Voltar ao modo gerente" reabre ela (task 118, passo 3)
			router.replace(
				comDestino(
					`/dwhub/sem-permissao?pagina=${encodeURIComponent(pagina)}&exigido=${papeis[0]}`,
					`${window.location.pathname}${window.location.search}`,
				),
			)
		}
	}, [carregando, erro, permitido, pagina, papeis, router])

	// Antes, releitura do perfil deixava a tela em branco e o erro de rede mandava para "sem permissão".
	if (erro && !perfil) return <EstadoSemPerfil erro />
	if (carregando && !perfil) return <EstadoSemPerfil />
	if (!permitido || !perfil) return null
	return (
		<AreasDoPapel.Provider value={perfil.papel === 'GERENTE' ? AREAS_DO_GERENTE : undefined}>
			{children(iniciais, perfil)}
		</AreasDoPapel.Provider>
	)
}
