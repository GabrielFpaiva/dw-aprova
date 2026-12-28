'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'
import { EstadoDaTela } from '@/components/hub/EstadoDaTela'
import { EsteiraConectada } from '@/components/hub/gerente/conectadas/EsteiraConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { CabecalhoDaFila } from '@/components/hub/gerente/Leads'
import { NAVBAR_DO_GERENTE } from '@/components/hub/gerente/navbar'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { celularAbreALista, ehLinkAntigoDaLista } from '@/lib/hub/esteira'
import { LARGURA_DA_GAVETA } from '@/lib/hub/gavetaDaNavbar'

/**
 * B02 · Meus leads, do corretor; a esteira, da Gerente (task 130.1). A Lista dela (A02) mora em `/dwhub/leads/lista`.
 * A mesma rota por papel, como `/dwhub/clientes` e `/dwhub/imoveis`.
 */
export default function LeadsPage() {
	return (
		// status, busca e os filtros da Gerente moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR', 'GERENTE']} pagina="Leads">
				{(iniciais, perfil) =>
					perfil.papel === 'GERENTE' ? (
						<LeadsDaGerente iniciais={iniciais} />
					) : (
						<LeadsDoCorretorConectada iniciais={iniciais} nome={perfil.nome} />
					)
				}
			</ExigePapel>
		</Suspense>
	)
}

/** O link salvo com filtro da A02 vai para a Lista, sem montar a esteira (nem ler a API dela) no caminho. */
function LeadsDaGerente({ iniciais }: { iniciais: string }) {
	const router = useRouter()
	const consulta = useSearchParams()
	const daLista = ehLinkAntigoDaLista(consulta)
	// decidido na chegada: a troca de etapa ou de filtro na própria esteira não a fecha
	const [doCelular] = useState(() =>
		celularAbreALista(
			consulta,
			typeof window !== 'undefined' && window.matchMedia(`(max-width: ${LARGURA_DA_GAVETA}px)`).matches,
		),
	)
	useEffect(() => {
		if (daLista) router.replace(`/dwhub/leads/lista?${consulta}`)
		else if (doCelular) router.replace('/dwhub/leads/lista')
	}, [daLista, doCelular, consulta, router])

	if (daLista || doCelular)
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A02}
				cabecalho={<CabecalhoDaFila />}
				navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais }}
			/>
		)
	return <EsteiraConectada iniciais={iniciais} />
}
