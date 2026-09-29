'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { ehProducao } from '@/lib/hub/ambiente'
import { chegouPeloRouter } from '@/lib/hub/navegacao'
import { pendenciaPorId, pendenciasEmOrdem } from '@/lib/hub/pendencias'
import type { Perfil } from '@/lib/hub/perfil'
import { destinoDoVoltar } from '@/lib/hub/voltar'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_CORRETOR, type AreaHub, type NavbarProps } from '../../Navbar'
import { EmConstrucao, ListaDoQueFalta } from '../EmConstrucao'

const AREAS: Partial<Record<Perfil['papel'], AreaHub[]>> = {
	CORRETOR: AREAS_DO_CORRETOR,
	CORRESPONDENTE: AREAS_DO_CORRESPONDENTE,
}

function navbarDoPapel(iniciais: string, papel: Perfil['papel']): NavbarProps {
	return { iniciais, areas: AREAS[papel], temNotificacao: true }
}

/** G06 ligada: o "Voltar" volta, ou vai ao início quando a tela foi aberta direto. */
export function EmConstrucaoConectada({
	id,
	iniciais,
	papel,
}: {
	id: string
	iniciais: string
	papel: Perfil['papel']
}) {
	const router = useRouter()
	const rota = usePathname()
	return (
		<EmConstrucao
			navbar={navbarDoPapel(iniciais, papel)}
			pendencia={pendenciaPorId(id)}
			idPedido={id}
			producao={ehProducao()}
			aoVoltar={() => {
				const destino = destinoDoVoltar(
					window.history.length,
					document.referrer,
					window.location.origin,
					chegouPeloRouter(rota),
				)
				if (destino === 'voltar') router.back()
				else router.push(destino)
			}}
		/>
	)
}

/** G06.1: ferramenta da equipe. Em produção volta ao início (spec, "A página da lista"). */
export function ListaDoQueFaltaConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const router = useRouter()
	const producao = ehProducao()
	useEffect(() => {
		if (producao) router.replace('/dwhub')
	}, [producao, router])
	if (producao) return null
	return <ListaDoQueFalta navbar={navbarDoPapel(iniciais, papel)} itens={pendenciasEmOrdem()} />
}
