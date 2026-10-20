import { Botao } from '../ui/Botao'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

/** O anel do pen (200 × 200, trilha `divider` de 8): o arco verde de 120°, do topo para a direita, girando. */
const RAIO = 96
const VOLTA = 2 * Math.PI * RAIO

function AnelDeEspera() {
	return (
		<div className="flex h-75 items-center justify-center">
			<svg viewBox="0 0 200 200" aria-hidden="true" className="size-50 -rotate-90 motion-safe:animate-spin">
				<circle cx="100" cy="100" r={RAIO} fill="none" strokeWidth="8" className="stroke-divider" />
				<circle
					cx="100"
					cy="100"
					r={RAIO}
					fill="none"
					strokeWidth="8"
					strokeDasharray={`${VOLTA / 3} ${VOLTA}`}
					className="stroke-green"
				/>
			</svg>
		</div>
	)
}

/**
 * 04E · Espera da identidade (`xfsxh`): a decisão da Didit chegando. "Demorou" (`u3Utw`) é a dos 2 minutos: a gente
 * avisa por e-mail, e o cliente vai aos imóveis.
 */
export function EsperaDaIdentidade({
	demorou = false,
	aoVerImoveis,
	aoVoltar,
}: {
	demorou?: boolean
	aoVerImoveis: () => void
	aoVoltar: () => void
}) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			acoes={demorou ? <Botao onClick={aoVerImoveis}>Ver os imóveis</Botao> : undefined}
		>
			<div className="flex flex-col gap-4 px-6 pt-2.5" aria-live="polite">
				<Titulo menor>{demorou ? 'Ainda estamos confirmando' : 'Estamos confirmando sua identidade'}</Titulo>
				<Apoio>
					{demorou
						? 'A gente avisa por e-mail quando sair. Enquanto isso, veja os imóveis.'
						: 'Leva poucos segundos. Não feche o aplicativo.'}
				</Apoio>
				<AnelDeEspera />
			</div>
		</Tela>
	)
}
