'use client'

import { ListChecks, PhoneCall } from 'lucide-react'
import { DESFECHOS_DO_CONTATO } from '@/lib/hub/followUp'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

export interface DialogoDeContatoProps {
	/** "Jéssica Oliveira · Crédito recusado" */
	subtitulo: string
	/** O desfecho escolhido; `''` enquanto ninguém escolheu. */
	desfecho: string
	enviando?: boolean
	/** A recusa da API, acima do rodapé. */
	erro?: string
	aoEscolher?: (desfecho: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * O contato do follow-up mensal (task 71): o corretor falou com o cliente e diz o que ficou — o próximo
 * em 30 dias, ou o fim. O pen não desenha este diálogo; a casca é a do `Dialogo`, como a triagem.
 */
export function DialogoDeContato(props: DialogoDeContatoProps) {
	const escolhido = props.desfecho !== ''
	return (
		<Dialogo
			topo={251}
			icone={PhoneCall}
			tom="navy"
			titulo="Registrar contato"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.enviando ? 'Registrando…' : 'Registrar contato',
				icone: PhoneCall,
				carregando: props.enviando,
				desabilitado: !escolhido,
				dica: escolhido ? undefined : 'Escolha como foi o contato',
				aoClicar: escolhido ? props.aoConfirmar : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				O próximo contato fica para 30 dias depois de hoje, e você é avisado no dia. Encerrado, o cliente sai
				desta lista.
			</p>
			<CampoDeEscolha
				rotulo="Como foi o contato"
				icone={ListChecks}
				vazio="Escolha o desfecho"
				opcoes={DESFECHOS_DO_CONTATO.map(d => ({ valor: d.valor, rotulo: d.rotulo }))}
				value={props.desfecho}
				// sem `disabled` com o envio em voo: tiraria o foco de dentro do diálogo; a troca só não vale
				aria-readonly={props.enviando || undefined}
				onChange={e => {
					if (!props.enviando) props.aoEscolher?.(e.target.value)
				}}
			/>
		</Dialogo>
	)
}
