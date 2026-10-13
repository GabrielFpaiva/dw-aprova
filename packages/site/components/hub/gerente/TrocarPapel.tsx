'use client'

import { TriangleAlert, UserCog, Users } from 'lucide-react'
import { textoDaTrocaDePapel } from '@/lib/hub/gerente'
import { PAPEL_LEGIVEL } from '@/lib/papeis'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

/** Os papéis que a API aceita na troca (`PAPEIS_CONVIDAVEIS`): os mesmos do convite. */
const PAPEIS = Object.entries(PAPEL_LEGIVEL).map(([valor, rotulo]) => ({ valor, rotulo }))

export interface TrocarPapelProps {
	nome: string
	/** "Gerente · sergio.prado@dwaprova.com.br" */
	subtitulo: string
	/** O papel de hoje: vem marcado, e escolher ele mesmo não troca nada. */
	papelAtual: string
	papel: string
	/** O que impede a troca (`quemSegueATrocaDePapel`): o botão desliga e o diálogo diz o que fazer antes. */
	bloqueio?: string | null
	enviando?: boolean
	/** A recusa da API (`mensagemDoErroDaTrocaDePapel`). */
	erro?: string
	aoEscolher?: (papel: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * D03.6 · Trocar papel (ifutS), da linha da equipe (task 25, decisão de 12/10): um diálogo e não a tela
 * 63 do mapa, porque a única escolha é o papel. Vale para toda linha ativa, a do próprio Gerente inclusive
 * (a API não deixa a casa sem Gerente).
 */
export function TrocarPapel(props: TrocarPapelProps) {
	const texto = props.bloqueio
		? null
		: textoDaTrocaDePapel(props.nome, props.papel === props.papelAtual ? '' : props.papel)
	return (
		<Dialogo
			topo={161}
			icone={UserCog}
			tom="navy"
			titulo={`Trocar o papel de ${props.nome}`}
			subtitulo={props.subtitulo}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				carregando: props.enviando,
				rotulo: props.enviando ? 'Trocando…' : 'Trocar papel',
				icone: UserCog,
				desabilitado: !!props.bloqueio || !props.papel || props.papel === props.papelAtual || props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<CampoDeEscolha
				rotulo="Papel"
				icone={Users}
				opcoes={PAPEIS}
				disabled={!!props.bloqueio}
				value={props.papel}
				onChange={e => props.aoEscolher?.(e.target.value)}
			/>
			{props.bloqueio ? (
				<p className="dwhub-nota" data-tom="warn" role="note">
					<TriangleAlert size={18} />
					<span>{props.bloqueio}</span>
				</p>
			) : texto ? (
				<p className="dwhub-dialogo-explicacao">{texto}</p>
			) : null}
		</Dialogo>
	)
}
