'use client'

import { Building2, Lock, MessageSquareText } from 'lucide-react'
import { useRef } from 'react'
import { Avatar } from '../Avatar'
import { Botao } from '../Botao'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'
import { Selo } from '../Selo'

export interface AlternativaDeUnidade {
	interesseId: string
	unidade: string
	detalhe: string
}

export interface UnidadeTomadaProps {
	/** "Reserva do Vale · T2 · 411" */
	unidade: string
	/** "Diego Barros iniciou uma negociação nessa unidade há poucos segundos…" */
	explicacao: string
	/** Quem chegou antes; null quando a API não diz quem foi. */
	quemFicou: { iniciais: string; nome: string; quando: string } | null
	/** As outras unidades em que este cliente tem interesse e que seguem livres. */
	alternativas: AlternativaDeUnidade[]
	aoEscolher?: (interesseId: string) => void
	aoVerEstoque?: () => void
	aoAvisarCliente?: () => void
	/** O Esc: fecha o diálogo e volta à escolha da B07, sem sair dela. */
	aoFechar?: () => void
}

/**
 * B12 · A unidade foi bloqueada por outro corretor (AUSgi). Não é erro de quem clicou: é a corrida
 * que `IniciarNegociacao` resolve dentro da transação, contada para quem perdeu — com o que dá
 * para fazer em seguida, em vez de só um "não foi possível".
 */
export function UnidadeTomada(props: UnidadeTomadaProps) {
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	/**
	 * Task 46, pergunta 2: é `alertdialog` sem "Cancelar", e um que não fecha com Esc prende quem usa
	 * teclado. O Esc volta à escolha da B07. Não é o "Ver estoque completo", que sai para a B10 e perde
	 * o cliente (review da task 46).
	 */
	useFocoDoDialogo(cartao, { aoCancelar: props.aoFechar })
	return (
		<FundoDoDialogo topo="152">
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				data-largo
				role="alertdialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho" data-respiro="24">
					<span className="dwhub-dialogo-icone" data-tom="danger" data-tamanho="48">
						<Lock size={22} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>Essa unidade acabou de ser bloqueada</h2>
						<p id={ids.subtitulo}>{props.unidade}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo" data-respiro="18">
					<p className="dwhub-dialogo-explicacao">{props.explicacao}</p>
					{props.quemFicou ? (
						<div className="dwhub-quem-ficou">
							<Avatar iniciais={props.quemFicou.iniciais} tamanho={36} />
							<span className="dwhub-opcao-copy">
								<strong>{props.quemFicou.nome}</strong>
								<span>{props.quemFicou.quando}</span>
							</span>
						</div>
					) : null}
					{props.alternativas.length > 0 ? (
						<>
							<p className="dwhub-dialogo-saida">O que dá para fazer agora:</p>
							<div className="dwhub-alternativas">
								{props.alternativas.map(alternativa => (
									<div key={alternativa.interesseId} className="dwhub-alternativa">
										<span className="dwhub-opcao-copy">
											<strong>{alternativa.unidade}</strong>
											<span>{alternativa.detalhe}</span>
										</span>
										<Selo tom="green">Disponível</Selo>
										<Botao
											variante="aprovar"
											compacto
											aoClicar={() => props.aoEscolher?.(alternativa.interesseId)}
										>
											Escolher
										</Botao>
									</div>
								))}
							</div>
						</>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" icone={Building2} aoClicar={props.aoVerEstoque}>
						Ver estoque completo
					</Botao>
					<Botao variante="primario" icone={MessageSquareText} aoClicar={props.aoAvisarCliente}>
						Avisar o cliente
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
