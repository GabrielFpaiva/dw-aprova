import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { DocumentoEnquadrado } from '../ui/DocumentoEnquadrado'
import { Selo } from '../ui/Selo'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

type Props = {
	rostoEncontrado: boolean
	/** A foto tirada (`URL.createObjectURL`); sem ela, o cartão de exemplo (as stories). */
	previa?: string
	aoContinuar: () => void
	aoRefazer: () => void
	aoVoltar: () => void
}

/**
 * 04C · Confira a foto (`THjnw`) e sem rosto (`h0NVto`): a Human achou (ou não) o rosto na frente do documento. Sem
 * rosto, só refazer: a selfie não teria com o que comparar.
 */
export function ConfiraAFoto({ rostoEncontrado, previa, aoContinuar, aoRefazer, aoVoltar }: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			gapDasAcoes="gap-3.5"
			acoes={
				rostoEncontrado ? (
					<>
						<Botao onClick={aoContinuar}>Continuar</Botao>
						<Botao variante="secundario" onClick={aoRefazer}>
							Refazer a foto
						</Botao>
					</>
				) : (
					<Botao onClick={aoRefazer}>Refazer a foto</Botao>
				)
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2.5">
				<Titulo menor>{rostoEncontrado ? 'Confira a foto' : 'Não achamos o rosto'}</Titulo>
				<Apoio>
					{rostoEncontrado
						? 'Dá para ler todas as letras? Se sim, é só continuar.'
						: 'Tire de novo sem reflexo, com o documento inteiro na foto.'}
				</Apoio>
				<DocumentoEnquadrado foto={previa} aprovado={rostoEncontrado} />
				<div className="flex justify-center">
					{rostoEncontrado ? (
						<Selo icone={CheckCircle} tom="sucesso">
							Rosto encontrado no documento
						</Selo>
					) : (
						<Selo icone={WarningCircle} tom="atencao">
							Rosto não encontrado
						</Selo>
					)}
				</div>
			</div>
		</Tela>
	)
}
