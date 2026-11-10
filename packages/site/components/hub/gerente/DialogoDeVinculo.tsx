'use client'

import { Check, IdCard, Link2, ShieldCheck } from 'lucide-react'
import { Campo } from '../Campo'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'

/** Com quem ligar: o cliente com o mesmo WhatsApp (a sugestão da leitura) ou o CPF que o Gerente digita. */
export type EscolhaDoVinculo = 'sugestao' | 'cpf'

export interface DialogoDeVinculoProps {
	/** "Maria da Captura · WhatsApp (83) 9 9876-5432" */
	subtitulo: string
	/** O cliente com o mesmo WhatsApp, quando a leitura achou um. */
	sugestao: { nome: string } | null
	escolha: EscolhaDoVinculo
	/** O CPF como se digita, já com a máscara. */
	cpf: string
	/** O erro do CPF, depois de tentar vincular (a régua do cadastro). */
	erroDoCpf?: string
	vinculando?: boolean
	erro?: string
	/**
	 * O corretor completa o lead de que é responsável (pedido de 04/11): o cliente novo fica na carteira dele, e o
	 * de fora dela é recusado. Muda só os textos.
	 */
	doCorretor?: boolean
	/** Onde o foco cai ao fechar se o link que abriu saiu da página (o "Informar CPF" some com o vínculo). */
	focoDeRetorno?: () => HTMLElement | null
	aoEscolher?: (escolha: EscolhaDoVinculo) => void
	aoDigitarCpf?: (cpf: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * O "Vincular ao cliente" da A02 (task 75): o lead da página de captura chegou com nome e WhatsApp, sem CPF;
 * quando o corretor consegue o CPF, o Gerente liga os dois. O WhatsApp igual de um cliente vem como sugestão,
 * e o Gerente confirma que é a mesma pessoa — o número pode ser de outra da família. O diálogo não existe no
 * pen (ver a spec da task 75).
 *
 * O CPF fica `readOnly` enquanto vincula (lista do review: o que se digita não seria o que foi enviado), e a
 * escolha não muda no meio.
 */
export function DialogoDeVinculo(props: DialogoDeVinculoProps) {
	const peloCpf = props.escolha === 'cpf' || !props.sugestao
	const opcoes: { valor: EscolhaDoVinculo; rotulo: string }[] = props.sugestao
		? [
				{ valor: 'sugestao', rotulo: `${props.sugestao.nome}, cliente com o mesmo WhatsApp` },
				{ valor: 'cpf', rotulo: 'Outra pessoa: informar o CPF' },
			]
		: []
	return (
		<Dialogo
			topo={107}
			icone={Link2}
			focoDeRetorno={props.focoDeRetorno}
			tom="navy"
			titulo="Vincular ao cliente"
			subtitulo={props.subtitulo}
			erro={props.erro}
			rolavel
			aoCancelar={props.aoCancelar}
			bloqueado={props.vinculando}
			primario={{
				rotulo: 'Vincular',
				icone: Link2,
				carregando: props.vinculando,
				aoClicar: props.aoConfirmar,
			}}
		>
			{opcoes.length > 0 ? (
				<fieldset className="dwhub-opcoes">
					<legend>Quem é</legend>
					{opcoes.map(o => (
						<label
							key={o.valor}
							className="dwhub-opcao"
							data-slot="opcao"
							data-escolhida={props.escolha === o.valor || undefined}
						>
							<input
								type="radio"
								name="escolha-do-vinculo"
								value={o.valor}
								checked={props.escolha === o.valor}
								// em andamento a escolha não muda, sem `disabled` (que tiraria o foco de dentro do diálogo)
								onChange={() => (props.vinculando ? undefined : props.aoEscolher?.(o.valor))}
							/>
							<span className="dwhub-opcao-marca">
								{props.escolha === o.valor ? <Check size={11} strokeWidth={3} /> : null}
							</span>
							{o.rotulo}
						</label>
					))}
				</fieldset>
			) : null}
			{peloCpf ? (
				<Campo
					rotulo="CPF"
					icone={IdCard}
					placeholder="000.000.000-00"
					inputMode="numeric"
					autoComplete="off"
					value={props.cpf}
					erro={props.erroDoCpf}
					ajuda={
						props.doCorretor ? 'O CPF que a pessoa informou.' : 'O CPF que a pessoa informou ao corretor.'
					}
					readOnly={props.vinculando}
					onChange={e => props.aoDigitarCpf?.(e.target.value)}
				/>
			) : null}
			{props.doCorretor ? (
				<Nota icone={ShieldCheck}>
					Se o CPF não tem cadastro, a pessoa vira cliente na sua carteira, com o nome e o WhatsApp do lead.
					Se já é cliente seu, o lead passa a ser dele. Cliente de outra carteira fica com o Gerente.
				</Nota>
			) : (
				<Nota icone={ShieldCheck}>
					Se o CPF já tem cadastro, o lead passa a ser desse cliente (e, se ele já tinha lead, os dois viram
					um só). Se não tem, o cliente é cadastrado com o nome e o WhatsApp da captura. O corretor do lead
					passa a ser o do cliente, e os pedidos sobre os dados da pessoa vão junto.
				</Nota>
			)}
		</Dialogo>
	)
}
