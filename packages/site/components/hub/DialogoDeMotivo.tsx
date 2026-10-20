'use client'

import { type LucideIcon, MessageSquareText } from 'lucide-react'
import { AreaDeTexto } from './AreaDeTexto'
import { Dialogo, type TomDoIcone } from './Dialogo'

export interface DialogoDeMotivoProps {
	icone: LucideIcon
	tom: TomDoIcone
	titulo: string
	/** "Reserva do Vale · T3 · 1201" */
	subtitulo: string
	/** O rótulo e o ícone do botão que confirma ("Bloquear unidade", "Recusar"). */
	acao: { rotulo: string; icone: LucideIcon }
	/** O que acontece ao confirmar, numa frase, acima do motivo. */
	texto?: string
	motivo: string
	enviando?: boolean
	/** A recusa da API, acima do rodapé. */
	erro?: string
	aoMudarMotivo?: (motivo: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
	/** Onde o foco cai ao fechar quando a ação tirou da tela o controle que abriu o diálogo (`Dialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

/** Motivo em branco não confirma: é o que a API recusaria (422), e o motivo fica na auditoria. */
export const motivoEmBranco = (motivo: string) => motivo.trim() === ''

/**
 * O diálogo das ações que só andam com um motivo escrito: bloquear unidade (A10) e recusar a troca ou
 * o cancelamento pedido pelo corretor (A06). Substitui o `window.prompt`, que não dizia que o motivo
 * era obrigatório, não mostrava a recusa da API e deixava confirmar em branco (anexo B, itens 39 e A06).
 * O pen não desenha este diálogo; a casca é a do `Dialogo` e o campo é o "Motivo" dos diálogos da B08.
 */
export function DialogoDeMotivo(props: DialogoDeMotivoProps) {
	const vazio = motivoEmBranco(props.motivo)
	return (
		<Dialogo
			topo={251}
			icone={props.icone}
			tom={props.tom}
			titulo={props.titulo}
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			focoDeRetorno={props.focoDeRetorno}
			primario={{
				rotulo: props.enviando ? 'Enviando…' : props.acao.rotulo,
				icone: props.acao.icone,
				carregando: props.enviando,
				desabilitado: vazio || props.enviando,
				dica: vazio ? 'Escreva o motivo para continuar' : undefined,
				aoClicar: vazio ? undefined : props.aoConfirmar,
			}}
		>
			{props.texto ? <p className="dwhub-dialogo-texto">{props.texto}</p> : null}
			<AreaDeTexto
				rotulo="Motivo (obrigatório, fica na auditoria)"
				icone={MessageSquareText}
				altura={72}
				maxLength={500}
				value={props.motivo}
				disabled={props.enviando}
				onChange={e => props.aoMudarMotivo?.(e.target.value)}
			/>
		</Dialogo>
	)
}
