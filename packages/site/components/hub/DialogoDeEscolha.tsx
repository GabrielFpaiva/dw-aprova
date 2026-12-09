'use client'

import { Info, type LucideIcon, TriangleAlert } from 'lucide-react'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'
import { Nota } from './Nota'

export interface DialogoDeEscolhaProps {
	icone: LucideIcon
	titulo: string
	subtitulo: string
	campo: { rotulo: string; icone: LucideIcon; vazio: string }
	/** `null` enquanto a lista carrega. */
	opcoes: readonly { valor: string; rotulo: string }[] | null
	/** O valor escolhido; `''` enquanto ninguém escolheu. */
	escolhido: string
	/** O que dizer quando a lista chegou vazia. */
	semOpcoes: string
	/** Um aviso acima do campo: a lista veio cortada, e o que ficou de fora não aparece nela. */
	aviso?: string
	/** A leitura da lista falhou. */
	erro?: string
	primario: { rotulo: string; icone: LucideIcon }
	/** Escolheu e confirmou: a próxima tela está abrindo, e o primário gira até ela chegar. */
	indo?: boolean
	/** Onde o foco cai ao fechar se o botão que abriu saiu da página (`FocoDoDialogo.focoDeRetorno`). */
	focoDeRetorno?: () => HTMLElement | null
	aoEscolher?: (valor: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * Um diálogo que escolhe um item antes de abrir a tela dele: o "Nova simulação" do correspondente
 * (escolhe o processo e abre a C04) e o "Iniciar negociação" da B10 (escolhe o cliente e abre a
 * B07). Casca comum (`Dialogo`) com um `CampoDeEscolha`.
 */
export function DialogoDeEscolha(props: DialogoDeEscolhaProps) {
	const carregando = props.opcoes === null && !props.erro
	const vazia = props.opcoes !== null && props.opcoes.length === 0
	return (
		<Dialogo
			topo={107}
			icone={props.icone}
			focoDeRetorno={props.focoDeRetorno}
			tom="navy"
			titulo={props.titulo}
			subtitulo={props.subtitulo}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.indo}
			primario={{
				rotulo: props.primario.rotulo,
				icone: props.primario.icone,
				carregando: props.indo,
				desabilitado: !props.escolhido,
				aoClicar: props.aoConfirmar,
			}}
		>
			{props.aviso && !vazia ? (
				<Nota tom="warn" icone={TriangleAlert}>
					{props.aviso}
				</Nota>
			) : null}
			{vazia ? (
				<Nota icone={Info}>{props.semOpcoes}</Nota>
			) : (
				<CampoDeEscolha
					rotulo={props.campo.rotulo}
					icone={props.campo.icone}
					vazio={carregando ? 'Carregando…' : props.campo.vazio}
					opcoes={props.opcoes ? [...props.opcoes] : []}
					disabled={carregando || !!props.erro || props.indo}
					value={props.escolhido}
					onChange={evento => props.aoEscolher?.(evento.target.value)}
				/>
			)}
		</Dialogo>
	)
}
