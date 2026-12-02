'use client'

import { Check, ClipboardCheck, Copy, ListChecks, MessageSquareText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { TRIAGENS, triagemCompleta } from '@/lib/hub/triagem'
import { AreaDeTexto } from './AreaDeTexto'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'

export interface DialogoDeTriagemProps {
	/** "Ana Souza · WhatsApp (83) 99999-0000" */
	subtitulo: string
	/** O CPF inteiro, já formatado; em linha própria, com o botão que o copia. Sem ele, a linha não existe. */
	cpf?: string
	/** O valor escolhido; `''` enquanto ninguém escolheu. */
	triagem: string
	descricao: string
	enviando?: boolean
	/** A recusa da API, acima do rodapé. */
	erro?: string
	/** Onde o foco cai ao fechar se o botão que abriu saiu da página (`FocoDoDialogo.focoDeRetorno`). */
	focoDeRetorno?: () => HTMLElement | null
	aoEscolher?: (triagem: string) => void
	aoDescrever?: (descricao: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/** Quanto tempo o "Copiado" fica à vista. */
const COPIADO_MS = 2000

/** Copia o CPF para a área de transferência; o ícone vira um "ok" por 2 s. Sem permissão do navegador, não faz nada. */
function BotaoCopiarCpf({ cpf }: { cpf: string }) {
	const [copiado, setCopiado] = useState(false)
	useEffect(() => {
		if (!copiado) return
		const tempo = setTimeout(() => setCopiado(false), COPIADO_MS)
		return () => clearTimeout(tempo)
	}, [copiado])
	return (
		<button
			type="button"
			className="dwhub-copiar"
			aria-label="Copiar CPF"
			onClick={() => {
				navigator.clipboard
					.writeText(cpf)
					.then(() => setCopiado(true))
					.catch(() => {})
			}}
		>
			{copiado ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
			{copiado ? 'Copiado' : 'Copiar'}
		</button>
	)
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
			focoDeRetorno={props.focoDeRetorno}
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
				desabilitado: !completa,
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
			{props.cpf ? (
				<p className="dwhub-cpf-da-triagem" data-slot="cpf-da-triagem">
					<span>
						CPF <strong>{props.cpf}</strong>
					</span>
					<BotaoCopiarCpf cpf={props.cpf} />
				</p>
			) : null}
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
				value={props.descricao}
				readOnly={props.enviando}
				onChange={e => props.aoDescrever?.(e.target.value)}
			/>
		</Dialogo>
	)
}
