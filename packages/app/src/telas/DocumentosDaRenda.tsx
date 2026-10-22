import type { ReactNode } from 'react'
import type { DocumentoDaRenda } from '../lib/passos'
import { Botao } from '../ui/Botao'
import { CartaoDeDocumento } from '../ui/CartaoDeDocumento'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { ProgressoDosDocumentos } from '../ui/ProgressoDosDocumentos'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_PREAPROVACAO } from './PreAprovacaoIntro'

const TEXTO: Record<DocumentoDaRenda, { titulo: string; apoio: string }> = {
	CONTRACHEQUE: {
		titulo: 'Seus dois últimos contracheques',
		apoio: 'Pode ser foto ou arquivo em PDF — um de cada mês.',
	},
	EXTRATO_BANCARIO: {
		titulo: 'Seu extrato bancário',
		apoio: 'Pode ser foto ou arquivo em PDF, do banco que você mais usa.',
	},
}

type Props = {
	tipo: DocumentoDaRenda
	vagas: { nome: string; enviado: boolean }[]
	progresso: { enviados: number; total: number }
	/** A vaga que está subindo (o índice): ela mostra "Enviando…", e as outras esperam. */
	enviando?: number | null
	erro?: string
	aoEnviar: (vaga: number) => void
	/** Com todas as vagas enviadas, o "Continuar" leva ao próximo passo; antes, fica bloqueado (como no desenho). */
	aoContinuar: () => void
	aoVoltar: () => void
	/** O `<input type="file">` escondido do envio. */
	campo?: ReactNode
	/**
	 * O aviso de quem não sabe a situação de agora (a jornada não pôde ser relida). Com ele, as vagas não se tocam e o
	 * "Continuar" fica bloqueado: o dado na tela pode estar velho.
	 */
	semSituacao?: ReactNode
}

/** 05C · Contracheques (`p1ToRR`) e 05D · Extrato bancário (`IqsYK`): uma vaga por documento; a vaga que falta envia. */
export function DocumentosDaRenda({
	tipo,
	vagas,
	progresso,
	enviando = null,
	erro,
	aoEnviar,
	aoContinuar,
	aoVoltar,
	campo,
	semSituacao,
}: Props) {
	const completo = vagas.every(v => v.enviado)
	const bloqueada = semSituacao !== undefined
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			topo={<ProgressoDosDocumentos {...progresso} />}
			acoes={
				<>
					{semSituacao}
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao variante={completo && !bloqueada ? 'primario' : 'bloqueado'} onClick={aoContinuar}>
						Continuar
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-3.5 px-6 pt-3.5">
				<Titulo menor>{TEXTO[tipo].titulo}</Titulo>
				<Apoio>{TEXTO[tipo].apoio}</Apoio>
				<div className="flex flex-col gap-3">
					{vagas.map((v, i) => (
						<CartaoDeDocumento
							key={v.nome}
							nome={v.nome}
							situacao={v.enviado ? 'Enviado' : 'Enviar'}
							tom={v.enviado ? 'revisao' : 'falta'}
							ocupado={enviando === i}
							aoTocar={
								v.enviado || bloqueada || (enviando !== null && enviando !== i)
									? undefined
									: () => aoEnviar(i)
							}
						/>
					))}
				</div>
				{campo}
			</div>
		</Tela>
	)
}
