'use client'

import { TriangleAlert, UserRoundCheck, UserRoundX } from 'lucide-react'
import { useRef } from 'react'
import { Botao } from '../Botao'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { CartaoDoDialogo, Dialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'

export interface DesativarCorretorProps {
	nome: string
	/** "Corretora · 32 clientes na carteira" */
	subtitulo: string
	/**
	 * Quem sai é correspondente: vão os processos abertos, a outro correspondente (anexo B, item 43).
	 * Sem ela, é o corretor e a carteira, como no pen.
	 */
	doCorrespondente?: boolean
	/**
	 * Quem pode receber, sem o próprio (`destinosDaOrigem`): os ativos do mesmo papel, ou os corretores
	 * ativos quando quem sai é a gerente (task 118).
	 */
	destinos: { valor: string; rotulo: string }[]
	/** A lista de destinos ainda carrega (a gerente lê os corretores à parte): o campo diz isso. */
	carregandoDestinos?: boolean
	destinoId: string
	enviando?: boolean
	/** O texto do erro da API (`mensagemDoErroDaEquipe`), abaixo da nota. */
	erro?: string
	aoEscolherDestino?: (destinoId: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

const TEXTO = {
	CORRETOR: {
		texto:
			'A carteira passa inteira para o corretor que você escolher: clientes, negociações e visitas. Negociação com processo de financiamento continua com o mesmo correspondente.',
		rotulo: 'Quem recebe a carteira',
		ajuda: 'Só corretores ativos aparecem aqui.',
		vazio: 'Escolha um corretor',
	},
	CORRESPONDENTE: {
		texto:
			'Os processos de financiamento abertos passam para o correspondente que você escolher, cada um com o seu histórico. O corretor e o cliente continuam os mesmos.',
		rotulo: 'Quem recebe os processos',
		ajuda: 'Só correspondentes ativos aparecem aqui.',
		vazio: 'Escolha um correspondente',
	},
} as const

/**
 * D03.1 · Desativar corretor com carteira (xjBPH) e D03.2, com a recusa da API (MPaej). Quando um
 * corretor sai, a carteira inteira muda de uma vez para o corretor escolhido (spec do Hub sem
 * admin, "Adotadas por padrão › Gerente"). A casca é a dos diálogos da negociação: rodapé "Voltar" e a
 * ação destrutiva, que fica desabilitada até haver destino.
 */
export function DesativarCorretor(props: DesativarCorretorProps) {
	const t = props.doCorrespondente ? TEXTO.CORRESPONDENTE : TEXTO.CORRETOR
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	// task 46: Esc é o "Voltar", menos com a desativação em andamento
	useFocoDoDialogo(cartao, { aoCancelar: props.aoVoltar, bloqueado: props.enviando })
	return (
		<FundoDoDialogo topo={235}>
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom="danger">
						<UserRoundX size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>Desativar {props.nome}</h2>
						<p id={ids.subtitulo}>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					<p className="dwhub-dialogo-texto">{t.texto}</p>
					<CampoDeEscolha
						rotulo={t.rotulo}
						icone={UserRoundCheck}
						ajuda={props.carregandoDestinos ? 'Carregando os corretores…' : t.ajuda}
						vazio={props.carregandoDestinos ? 'Carregando…' : t.vazio}
						opcoes={props.destinos}
						value={props.destinoId}
						onChange={e => props.aoEscolherDestino?.(e.target.value)}
					/>
					<p className="dwhub-nota" data-tom="danger" role="note">
						<TriangleAlert size={18} />
						<span>{props.nome} perde o acesso ao Hub agora. A transferência fica na auditoria.</span>
					</p>
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoVoltar}>
						Voltar
					</Botao>
					<Botao
						variante="destrutivo"
						icone={UserRoundX}
						desabilitado={!props.destinoId || props.enviando}
						aoClicar={props.aoConfirmar}
					>
						{props.enviando ? 'Enviando…' : 'Desativar e transferir'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}

export interface ConfirmarDesativacaoProps {
	nome: string
	/** "Correspondente · rodrigo@dwaprova.com.br" */
	subtitulo: string
	enviando?: boolean
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * Desativar sem nada a passar adiante (anexo B, item 43): antes era um clique no link da linha, sem
 * volta visível. O pen não desenha esta confirmação; a casca é a do `Dialogo`.
 */
export function ConfirmarDesativacao(props: ConfirmarDesativacaoProps) {
	return (
		<Dialogo
			topo={251}
			icone={UserRoundX}
			tom="danger"
			titulo={`Desativar ${props.nome}`}
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.enviando ? 'Desativando…' : 'Desativar',
				icone: UserRoundX,
				carregando: props.enviando,
				desabilitado: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-nota" data-tom="danger" role="note">
				<TriangleAlert size={18} />
				<span>
					{props.nome} perde o acesso ao Hub agora. Dá para reativar depois, pela mesma lista. A desativação
					fica na auditoria.
				</span>
			</p>
		</Dialogo>
	)
}
