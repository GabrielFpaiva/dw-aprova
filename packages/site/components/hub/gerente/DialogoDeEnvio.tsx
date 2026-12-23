'use client'

import { Check, Info, Search, Send, Timer } from 'lucide-react'
import { notaDoEnvio } from '@/lib/hub/envioDoLead'
import { Campo } from '../Campo'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'

export interface DialogoDeEnvioProps {
	/** "Enviar lead" ou "Redistribuir lead". */
	titulo: string
	/** "Ana Paula Moreira · hoje com Rafael Lima" */
	subtitulo: string
	busca: string
	/** Os corretores e as outras gerentes que casam com a busca, sem o responsável de hoje (`corretoresQueCasam`). */
	opcoes: readonly { id: string; nome: string; email: string; voce?: boolean }[]
	/** O envio em lote: o rodapé da gerente que se escolhe diz "Os leads passam a ser seus". */
	emLote?: boolean
	/** O id escolhido; `null` enquanto ninguém escolheu. */
	escolhido: string | null
	/** A busca não achou ninguém, ou a equipe não tem mais ninguém ativo que receba o lead. */
	semOpcoes: string
	enviando?: boolean
	erro?: string
	/**
	 * O lead está com um corretor pela distribuição automática (`avisoDaDistribuicao`): enviar tira o lead dele na hora
	 * (decisão de 22/12). Ausente no envio da gerente e no lote.
	 */
	aviso?: string | null
	/** Onde o foco cai ao fechar se o botão que abriu saiu da página (o "Enviar" some com o envio aguardando). */
	focoDeRetorno?: () => HTMLElement | null
	aoBuscar?: (texto: string) => void
	aoEscolher?: (id: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * O "Enviar lead" da A02 (task 63): o Gerente busca o corretor por nome ou e-mail (e CRECI, com a task
 * 64) e escolhe numa lista de opções. O corretor tem 5 minutos para aceitar; sem resposta, o lead volta à
 * fila do Gerente. O diálogo não existe no pen (ver a spec da task 63).
 *
 * O campo fica `readOnly` enquanto envia (lista do review: o que se digita não seria o que foi enviado).
 */
export function DialogoDeEnvio(props: DialogoDeEnvioProps) {
	/**
	 * A escolha vale só se ainda está nas opções: a releitura pode tirá-la (a própria gerente que acabou de
	 * virar a responsável; o corretor que deixou de estar ativo), e o primário não fica armado sem rádio marcado.
	 */
	const escolhaValida = props.opcoes.some(c => c.id === props.escolhido)
	const comVoce = props.opcoes.some(c => c.voce)
	return (
		<Dialogo
			topo={107}
			icone={Send}
			focoDeRetorno={props.focoDeRetorno}
			tom="navy"
			titulo={props.titulo}
			subtitulo={props.subtitulo}
			erro={props.erro}
			rolavel
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				rotulo: 'Enviar lead',
				icone: Send,
				carregando: props.enviando,
				desabilitado: !escolhaValida,
				dica: escolhaValida ? undefined : comVoce ? 'Escolha quem recebe o lead.' : 'Escolha um corretor.',
				aoClicar: props.aoConfirmar,
			}}
		>
			{props.aviso ? <Nota icone={Info}>{props.aviso}</Nota> : null}
			<Campo
				rotulo="Buscar corretor"
				icone={Search}
				placeholder="Nome ou e-mail"
				value={props.busca}
				readOnly={props.enviando}
				onChange={e => props.aoBuscar?.(e.target.value)}
			/>
			{props.opcoes.length === 0 ? (
				<p className="dwhub-dialogo-explicacao">{props.semOpcoes}</p>
			) : (
				<fieldset className="dwhub-opcoes">
					<legend>{comVoce ? 'Quem recebe' : 'Corretor'}</legend>
					{props.opcoes.map(c => (
						<label
							key={c.id}
							className="dwhub-opcao"
							data-slot="opcao"
							data-escolhida={props.escolhido === c.id || undefined}
						>
							<input
								type="radio"
								name="corretor-do-envio"
								value={c.id}
								checked={props.escolhido === c.id}
								// em andamento a escolha não muda, sem `disabled` (que tiraria o foco de dentro do diálogo)
								onChange={() => (props.enviando ? undefined : props.aoEscolher?.(c.id))}
							/>
							<span className="dwhub-opcao-marca">
								{props.escolhido === c.id ? <Check size={11} strokeWidth={3} /> : null}
							</span>
							{c.nome} · {c.email}
						</label>
					))}
				</fieldset>
			)}
			<Nota icone={Timer}>
				{notaDoEnvio(
					props.opcoes.some(c => c.voce && c.id === props.escolhido),
					!!props.emLote,
				)}
			</Nota>
		</Dialogo>
	)
}
