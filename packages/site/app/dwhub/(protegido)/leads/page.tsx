'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'
import { EstadoDaTela } from '@/components/hub/EstadoDaTela'
import { EsteiraConectada } from '@/components/hub/gerente/conectadas/EsteiraConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { CabecalhoDaFila } from '@/components/hub/gerente/Leads'
import { NAVBAR_DO_GERENTE } from '@/components/hub/gerente/navbar'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { ehLinkAntigoDaLista } from '@/lib/hub/esteira'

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
	useEffect(() => {
		if (daLista) router.replace(`/dwhub/leads/lista?${consulta}`)
	}, [daLista, consulta, router])

	if (daLista)
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A02}
				cabecalho={<CabecalhoDaFila />}
				navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais }}
			/>
		)
	return <EsteiraConectada iniciais={iniciais} />
}
