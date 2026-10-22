import { FileText, House, IdentificationCard } from '@phosphor-icons/react'
import type { LinhaDoResumo } from '../lib/passos'
import { Botao } from '../ui/Botao'
import { CartaoDeDocumento } from '../ui/CartaoDeDocumento'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { ProgressoDosDocumentos } from '../ui/ProgressoDosDocumentos'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_PREAPROVACAO } from './PreAprovacaoIntro'

const ICONE = { identidade: IdentificationCard, documento: FileText, casa: House }

/** 05F · Tudo pronto (`IZFI6`; sem carteira, `toWmL`): o resumo e o "Mandar para a análise". */
export function ResumoDosDocumentos({
	linhas,
	progresso,
	ocupado = false,
	erro,
	aoMandar,
	aoVoltar,
}: {
	linhas: LinhaDoResumo[]
	progresso: { enviados: number; total: number }
	ocupado?: boolean
	erro?: string
	aoMandar: () => void
	aoVoltar: () => void
}) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			topo={<ProgressoDosDocumentos {...progresso} />}
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao ocupado={ocupado} onClick={aoMandar}>
						Mandar para a análise
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-3.5 px-6 pt-3.5">
				<Titulo menor>Tudo pronto</Titulo>
				<Apoio>Confira o resumo antes de mandar para a análise.</Apoio>
				<div className="flex flex-col gap-3">
					{linhas.map(l => (
						<CartaoDeDocumento
							key={l.nome}
							nome={l.nome}
							situacao={l.situacao}
							tom="revisao"
							icone={ICONE[l.icone]}
							fim="feito"
						/>
					))}
				</div>
			</div>
		</Tela>
	)
}
