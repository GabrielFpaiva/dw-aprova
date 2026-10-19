'use client'

import { CalendarCheck, Check, Info } from 'lucide-react'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'

export interface DialogoDeDesfechoProps {
	/** Quem e onde: "Ana Souza · Torre A, 101 · visita de 18/10". */
	detalhe: string
	/** O que o corretor marcou; `null` enquanto não marcou (o primário fica desligado). */
	escolha: boolean | null
	enviando?: boolean
	/** A recusa da API que deixa tentar de novo (a de rede); as outras fecham o diálogo. */
	erro?: string
	aoEscolher?: (compareceu: boolean) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
	/** Onde o foco cai ao fechar se o botão da linha que abriu saiu da página (`Dialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

const OPCOES = [
	{ compareceu: true, rotulo: 'O cliente compareceu' },
	{ compareceu: false, rotulo: 'O cliente não compareceu' },
] as const

/**
 * O desfecho da visita na B05 do corretor: compareceu ou não. Sem nó no pen: a casca é a do `Dialogo`
 * compartilhado (como o `DialogoDeCancelarPedido`), com os rádios do `fieldset.dwhub-opcoes` da visita.
 */
export function DialogoDeDesfecho(props: DialogoDeDesfechoProps) {
	return (
		<Dialogo
			topo={199}
			icone={CalendarCheck}
			tom="navy"
			titulo="Como foi a visita?"
			subtitulo={props.detalhe}
			erro={props.erro}
			aoCancelar={props.aoVoltar}
			rotuloDoCancelar="Voltar"
			bloqueado={props.enviando}
			focoDeRetorno={props.focoDeRetorno}
			primario={{
				rotulo: props.enviando ? 'Registrando…' : 'Registrar',
				icone: Check,
				carregando: props.enviando,
				desabilitado: props.escolha === null,
				aoClicar: props.aoConfirmar,
			}}
		>
			<fieldset className="dwhub-opcoes" disabled={props.enviando}>
				<legend>Como foi a visita</legend>
				{OPCOES.map(opcao => (
					<label
						key={String(opcao.compareceu)}
						className="dwhub-opcao"
						data-slot="opcao"
						data-escolhida={props.escolha === opcao.compareceu || undefined}
					>
						<input
							type="radio"
							name="desfecho-da-visita"
							value={String(opcao.compareceu)}
							checked={props.escolha === opcao.compareceu}
							onChange={() => props.aoEscolher?.(opcao.compareceu)}
						/>
						<span className="dwhub-opcao-marca">
							{props.escolha === opcao.compareceu ? <Check size={12} strokeWidth={3} /> : null}
						</span>
						<span className="dwhub-opcao-copy">
							<strong>{opcao.rotulo}</strong>
						</span>
					</label>
				))}
			</fieldset>
			<Nota tom="info" icone={Info}>
				O interesse não avança sozinho. Depois, marque se o cliente escolheu o imóvel ou agende outra visita.
			</Nota>
		</Dialogo>
	)
}
