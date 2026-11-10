'use client'

import { useEffect, useMemo, useState } from 'react'
import { FormularioDeCaptura } from '@/components/captura/FormularioDeCaptura'
import { gravarLiberado } from '@/lib/acessoAoApp'
import {
	CHAVE_CONSENTIMENTO,
	criarPixelDaCampanha,
	type EscolhaDeMedicao,
	lerEscolha,
	pixelConfigurado,
} from '@/lib/pixelDaCampanha'

export function CapturaDaCampanha({ pixelId }: { pixelId: string }) {
	const pixel = useMemo(() => criarPixelDaCampanha(pixelId), [pixelId])
	const [escolha, setEscolha] = useState<EscolhaDeMedicao | null>(null)
	const [pronto, setPronto] = useState(false)
	const [editar, setEditar] = useState(false)

	useEffect(() => {
		let salva: EscolhaDeMedicao | null = null
		try {
			salva = lerEscolha(window.localStorage)
		} catch {
			/* Navegador sem armazenamento. */
		}
		setEscolha(salva)
		setPronto(true)
		pixel.consentir(salva === 'aceito')
		return () => pixel.consentir(false)
	}, [pixel])

	function escolher(valor: EscolhaDeMedicao) {
		setEscolha(valor)
		setEditar(false)
		try {
			window.localStorage.setItem(CHAVE_CONSENTIMENTO, valor)
		} catch {
			/* Vale nesta visita. */
		}
		pixel.consentir(valor === 'aceito')
	}

	return (
		<>
			<FormularioDeCaptura
				campanha
				aoReceber={async () => {
					gravarLiberado()
					await pixel.registrarLead()
				}}
			/>
			{pronto && pixelConfigurado(pixelId) && (
				<div className="campanha-medicao">
					{escolha && !editar ? (
						<button type="button" onClick={() => setEditar(true)}>
							Preferências de cookies
						</button>
					) : (
						<>
							<p>
								Podemos usar cookies da Meta para medir nossos anúncios? Você pode continuar o cadastro mesmo
								recusando. <a href="#privacidade">Saiba mais</a>.
							</p>
							<div>
								<button type="button" onClick={() => escolher('recusado')}>
									Recusar
								</button>
								<button type="button" onClick={() => escolher('aceito')}>
									Aceitar
								</button>
							</div>
						</>
					)}
				</div>
			)}
		</>
	)
}
