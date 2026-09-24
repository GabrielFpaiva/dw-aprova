'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect } from 'react'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { ItensDoMenuDePerfil } from '../../MenuDePerfil'
import { itensDoMenuDePerfil } from '../../menuDoPerfil'

/**
 * O guard de papel por rota que o layout `(protegido)` deixou para quando houvesse rota com
 * papel mínimo: segue o contrato de `sem-permissao/page.tsx` (`?pagina=…&exigido=…`). A API
 * recusa do mesmo jeito; isto só evita pintar uma tela que vai responder 403.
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
	const { perfil, carregando, iniciais } = usePerfil()
	const permitido = perfil !== null && papeis.includes(perfil.papel)

	useEffect(() => {
		if (!carregando && !permitido) {
			router.replace(`/dwhub/sem-permissao?pagina=${encodeURIComponent(pagina)}&exigido=${papeis[0]}`)
		}
	}, [carregando, permitido, pagina, papeis, router])

	return permitido && perfil ? (
		<ItensDoMenuDePerfil.Provider value={itensDoMenuDePerfil(perfil.papel)}>
			{children(iniciais, perfil)}
		</ItensDoMenuDePerfil.Provider>
	) : null
}
