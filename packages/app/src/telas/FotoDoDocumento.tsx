import { Camera, Crop, Eye, ImageSquare, Sun } from '@phosphor-icons/react'
import { useRef } from 'react'
import { Dica } from '../ui/Dica'
import { DocumentoEnquadrado } from '../ui/DocumentoEnquadrado'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { OpcaoGrande } from '../ui/OpcaoGrande'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

const TEXTO = {
	frente: {
		titulo: 'Envie seu documento',
		apoio: 'Pode ser o RG ou a CNH. Primeiro a frente, depois o verso.',
	},
	verso: { titulo: 'Agora o verso', apoio: 'Vire o documento e fotografe o outro lado.' },
}

type Props = {
	lado: 'frente' | 'verso'
	aoEscolher: (arquivo: File) => void
	aoVoltar: () => void
	/** A foto escolhida sendo conferida (a Human procura o rosto): as opções esperam. */
	conferindo?: boolean
	erro?: string
}

/**
 * 04B · Foto do documento, frente (`zheKP`) e verso (`KjCG8`): a câmera de trás ou uma foto já salva, pelo seletor do
 * próprio aparelho (no APK, o do WebView do Capacitor). A foto não sai daqui antes do fim da selfie.
 */
export function FotoDoDocumento({ lado, aoEscolher, aoVoltar, conferindo = false, erro }: Props) {
	const camera = useRef<HTMLInputElement>(null)
	const galeria = useRef<HTMLInputElement>(null)
	const escolheu = (e: React.ChangeEvent<HTMLInputElement>) => {
		const arquivo = e.target.files?.[0]
		// o mesmo arquivo pode ser escolhido de novo (o "Refazer a foto")
		e.target.value = ''
		if (arquivo) aoEscolher(arquivo)
	}
	const { titulo, apoio } = TEXTO[lado]
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<OpcaoGrande
						icone={Camera}
						titulo="Fotografar documento"
						apoio="Usar a câmera do celular"
						andamento="Conferindo a foto…"
						ocupado={conferindo}
						aoTocar={() => camera.current?.click()}
					/>
					<OpcaoGrande
						icone={ImageSquare}
						titulo="Escolher da galeria"
						apoio="Buscar uma foto já salva"
						ocupado={conferindo}
						aoTocar={() => galeria.current?.click()}
					/>
					<input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={escolheu} />
					<input ref={galeria} type="file" accept="image/*" hidden onChange={escolheu} />
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2.5">
				<Titulo menor>{titulo}</Titulo>
				<Apoio>{apoio}</Apoio>
				<DocumentoEnquadrado />
				<div className="flex flex-col gap-3">
					<Dica icone={Sun}>Procure um lugar bem iluminado</Dica>
					<Dica icone={Crop} peso="bold">
						Encaixe o documento inteiro na foto
					</Dica>
					<Dica icone={Eye}>Confira se dá para ler todas as letras</Dica>
				</div>
			</div>
		</Tela>
	)
}
