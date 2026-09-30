'use client'

import { ClipboardCheck, ListChecks, MessageSquareText } from 'lucide-react'
import { DESCRICAO_MAXIMA, TRIAGENS, triagemCompleta } from '@/lib/hub/triagem'
import { AreaDeTexto } from './AreaDeTexto'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'

export interface DialogoDeTriagemProps {
	/** "Ana Souza · WhatsApp (83) 99999-0000" */
	subtitulo: string
	/** O valor escolhido; `''` enquanto ninguém escolheu. */
	triagem: string
	descricao: string
	enviando?: boolean
	/** A recusa da API, acima do rodapé. */
	erro?: string
	aoEscolher?: (triagem: string) => void
	aoDescrever?: (descricao: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * A triagem do lead (task 62, decisão 5): o que se apurou do nome, na lista fechada, e a descrição —
 * obrigatória no "Outro", nota opcional nas outras. Serve ao Gerente (A02) e ao correspondente a quem ele
 * a delegou (C01). O pen não desenha este diálogo; a casca é a do `Dialogo`, com os campos da B14.
 */
export function DialogoDeTriagem(props: DialogoDeTriagemProps) {
	const completa = triagemCompleta({ triagem: props.triagem, descricao: props.descricao })
	const outro = props.triagem === 'OUTRO'
	return (
		<Dialogo
			topo={251}
			icone={ClipboardCheck}
			tom="navy"
			titulo="Triar lead"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.enviando ? 'Salvando…' : 'Salvar triagem',
				icone: ClipboardCheck,
				carregando: props.enviando,
				desabilitado: !completa || props.enviando,
				dica: !props.triagem
					? 'Escolha o resultado da triagem'
					: !completa
						? 'Descreva a triagem para continuar'
						: undefined,
				aoClicar: completa ? props.aoConfirmar : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				O que você apurou do nome da pessoa. Não é a análise de crédito: ajuda o Gerente a decidir a quem
				mandar o lead.
			</p>
			<CampoDeEscolha
				rotulo="Resultado"
				icone={ListChecks}
				vazio="Escolha o resultado"
				opcoes={TRIAGENS.map(t => ({ valor: t.valor, rotulo: t.rotulo }))}
				value={props.triagem}
				// sem `disabled` com o envio em voo: tiraria o foco de dentro do diálogo; a troca só não vale
				aria-readonly={props.enviando || undefined}
				onChange={e => {
					if (!props.enviando) props.aoEscolher?.(e.target.value)
				}}
			/>
			<AreaDeTexto
				rotulo={outro ? 'Descrição (obrigatória em "Outro")' : 'Descrição (opcional)'}
				icone={MessageSquareText}
				altura={72}
				maxLength={DESCRICAO_MAXIMA}
				value={props.descricao}
				readOnly={props.enviando}
				onChange={e => props.aoDescrever?.(e.target.value)}
			/>
		</Dialogo>
	)
}
