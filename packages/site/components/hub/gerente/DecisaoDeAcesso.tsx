'use client'

import { KeyRound, ShieldX } from 'lucide-react'
import { Dialogo } from '../Dialogo'
import { DialogoDeMotivo } from '../DialogoDeMotivo'

export interface DecisaoDeAcessoProps {
	cliente: string
	/** Quem pediu o acesso (o corretor). */
	solicitante: string
	enviando?: boolean
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * D01 · Autorizar o acesso ao documento depois do prazo (LGPD). Antes era um clique só no botão da
 * linha, sem dizer o que libera (anexo B, P2 do N6). O pen não desenha a confirmação.
 */
export function AutorizarAcesso(props: DecisaoDeAcessoProps) {
	return (
		<Dialogo
			topo={251}
			icone={KeyRound}
			tom="green"
			titulo="Autorizar acesso"
			subtitulo={`${props.cliente} · pedido por ${props.solicitante}`}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: 'Autorizar acesso',
				icone: KeyRound,
				carregando: props.enviando,
				desabilitado: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-texto">
				{`${props.solicitante} volta a ver os documentos deste cliente, mesmo depois do prazo. São dados pessoais: autorize só com motivo de trabalho. A autorização fica na auditoria com o seu nome.`}
			</p>
		</Dialogo>
	)
}

/** D01 · Recusar o acesso, com o motivo obrigatório (antes, num `window.prompt`). */
export function RecusarAcesso(
	props: DecisaoDeAcessoProps & { motivo: string; aoMudarMotivo?: (motivo: string) => void },
) {
	return (
		<DialogoDeMotivo
			icone={ShieldX}
			tom="danger"
			titulo="Recusar acesso"
			subtitulo={`${props.cliente} · pedido por ${props.solicitante}`}
			texto={`${props.solicitante} continua sem ver os documentos deste cliente. O motivo fica na auditoria.`}
			acao={{ rotulo: 'Recusar acesso', icone: ShieldX }}
			motivo={props.motivo}
			enviando={props.enviando}
			erro={props.erro}
			aoMudarMotivo={props.aoMudarMotivo}
			aoCancelar={props.aoCancelar}
			aoConfirmar={props.aoConfirmar}
		/>
	)
}
