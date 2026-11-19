import { CameraSlash, Eyeglasses, Sun, WifiX } from '@phosphor-icons/react'
import type { Ref } from 'react'
import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'
import { CameraFacial } from '../ui/CameraFacial'
import { Dica } from '../ui/Dica'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

/**
 * `pronta`, antes do "Começar"; `medindo`, a câmera ligada até a piscada; `enviando`, o resultado indo à API;
 * `camera-negada` e `nao-carregou`, os dois que pedem "Tentar de novo".
 */
export type EstadoDaSelfie = 'pronta' | 'medindo' | 'enviando' | 'camera-negada' | 'nao-carregou'

type Props = {
	estado: EstadoDaSelfie
	/** O quadro escuro demais para medir (a claridade, antes de medir). */
	escuro?: boolean
	video?: Ref<HTMLVideoElement>
	aoComecar: () => void
	aoVoltar: () => void
	erro?: string
}

const AVISO = {
	escuro: { icone: Sun, texto: 'Está escuro. Acenda a luz ou chegue perto de uma janela.' },
	'camera-negada': {
		icone: CameraSlash,
		texto: 'Libere a câmera nas configurações do celular para continuar.',
	},
	'nao-carregou': { icone: WifiX, texto: 'Não carregou. Confira a internet e tente de novo.' },
}

/**
 * 04D · Selfie (`DqZ8O`), com a pouca luz (`ducZ4`), a câmera bloqueada (`KEkI4`) e os modelos que não carregaram
 * (`ZAe9c`): o aviso entra no lugar das dicas. O vídeo só aparece com a câmera ligada, e nunca sai do aparelho.
 */
export function Selfie({ estado, escuro = false, video, aoComecar, aoVoltar, erro }: Props) {
	const ligada = estado === 'medindo' || estado === 'enviando'
	const falhou = estado === 'camera-negada' || estado === 'nao-carregou'
	const aviso = falhou ? AVISO[estado] : ligada && escuro ? AVISO.escuro : undefined
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao ocupado={ligada} onClick={aoComecar}>
						{falhou || erro ? 'Tentar de novo' : 'Começar'}
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2.5">
				<Titulo menor>Agora uma foto do seu rosto</Titulo>
				<Apoio>Coloque o rosto dentro do círculo, olhe para a câmera e pisque.</Apoio>
				{aviso && <Aviso icone={aviso.icone}>{aviso.texto}</Aviso>}
				<CameraFacial ligada={ligada} video={video} />
				{!aviso && (
					<div className="flex flex-col gap-3">
						<Dica icone={Eyeglasses}>Tire óculos escuros e boné</Dica>
						<Dica icone={Sun}>Fique em um lugar claro</Dica>
					</div>
				)}
			</div>
		</Tela>
	)
}
