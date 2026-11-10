'use client'

import { Info, UserRoundCheck } from 'lucide-react'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'
import { Selo } from '../Selo'

export interface DialogoDeAtribuirPreAnaliseProps {
	/** O correspondente marcado no painel. */
	correspondente: string
	/** Falso: o escolhido está indisponível (o Gerente pode atribuir mesmo assim), e o nome leva o selo como no painel. */
	disponivel?: boolean
	cliente: string
	enviando?: boolean
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
	/** O painel some quando a órfã deixa de ser órfã: o foco não pode voltar ao "Atribuir" que saiu. */
	focoDeRetorno?: () => HTMLElement | null
}

/**
 * B16.2 · Atribuir a pré-análise (s9YuJ, task 106.5, E-3b): só a confirmação, porque a escolha é no painel (o desenho
 * vence a spec, decisão da orquestradora). O primário gira enquanto envia, e o diálogo não fecha no meio.
 */
export function DialogoDeAtribuirPreAnalise(props: DialogoDeAtribuirPreAnaliseProps) {
	return (
		<Dialogo
			topo={430}
			icone={UserRoundCheck}
			tom="navy"
			titulo={`Atribuir a pré-análise a ${props.correspondente}`}
			subtitulo={`${props.cliente} · documentos enviados pelo app`}
			erro={props.erro}
			rotuloDoCancelar="Voltar"
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			focoDeRetorno={props.focoDeRetorno}
			primario={{
				rotulo: 'Atribuir',
				icone: UserRoundCheck,
				carregando: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				{`${props.correspondente} passa a cuidar da pré-análise de ${props.cliente}, com os documentos que esperam.`}
			</p>
			{props.disponivel === false ? (
				<p className="dwhub-dialogo-explicacao">
					{props.correspondente} <Selo tom="warn">Indisponível</Selo>
				</p>
			) : null}
			<Nota icone={Info}>{`${props.correspondente} recebe um aviso. A troca fica na auditoria.`}</Nota>
		</Dialogo>
	)
}
