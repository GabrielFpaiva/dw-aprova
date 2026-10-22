'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { ImoveisConectada as ImoveisDoCorretorConectada } from '@/components/hub/corretor/conectadas/ImoveisConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { ImoveisConectada } from '@/components/hub/gerente/conectadas/ImoveisConectada'

/** `?cliente=` vem do detalhe do cliente: o corretor escolhe a unidade do interesse dele. */
function Tela() {
	const busca = useSearchParams()
	const cliente = busca.get('cliente') ?? undefined
	const abrir = busca.get('abrir') === '1'
	// 106.4: o empreendimento e o andar do único interesse vivo (o "Iniciar negociação" da B16)
	const empreendimento = busca.get('empreendimento')
	const andar = busca.get('andar')
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Imóveis">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<ImoveisDoCorretorConectada
						// o que a tela leu do endereço segue o endereço: outro cliente ou outro empreendimento, tela nova
						key={`${cliente ?? ''}|${abrir}|${empreendimento ?? ''}|${andar ?? ''}`}
						iniciais={iniciais}
						clienteId={cliente}
						abrir={abrir}
						empreendimentoDaUrl={empreendimento}
						andarDaUrl={andar}
					/>
				) : (
					<ImoveisConectada iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}

export default function ImoveisPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}
