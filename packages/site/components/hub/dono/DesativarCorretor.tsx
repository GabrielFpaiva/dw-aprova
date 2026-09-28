import { TriangleAlert, UserRoundCheck, UserRoundX } from 'lucide-react'
import { Botao } from '../Botao'
import { CampoDeEscolha } from '../CampoDeEscolha'

export interface DesativarCorretorProps {
	nome: string
	/** "Corretora · 32 clientes na carteira" */
	subtitulo: string
	/** Os corretores ativos que podem receber a carteira, sem o próprio (`destinosDaCarteira`). */
	destinos: { valor: string; rotulo: string }[]
	destinoId: string
	enviando?: boolean
	/** O texto do erro da API (`mensagemDoErroDaEquipe`), abaixo da nota. */
	erro?: string
	aoEscolherDestino?: (destinoId: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

/**
 * D03.1 · Desativar corretor com carteira (xjBPH) e D03.2, com a recusa da API (MPaej). Quando um
 * corretor sai, a carteira inteira muda de uma vez para o corretor escolhido (spec do Hub sem
 * admin, "Adotadas por padrão › Dono"). A casca é a dos diálogos da negociação: rodapé "Voltar" e a
 * ação destrutiva, que fica desabilitada até haver destino.
 */
export function DesativarCorretor(props: DesativarCorretorProps) {
	return (
		<div className="dwhub-fundo-escurecido" data-topo={235}>
			<div className="dwhub-dialogo" role="dialog" aria-modal="true" aria-labelledby="dwhub-dialogo-titulo">
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom="danger">
						<UserRoundX size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id="dwhub-dialogo-titulo">Desativar {props.nome}</h2>
						<p>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					<p className="dwhub-dialogo-texto">
						A carteira passa inteira para o corretor que você escolher: clientes, negociações e visitas.
						Negociação com processo de financiamento continua com o mesmo correspondente.
					</p>
					<CampoDeEscolha
						rotulo="Quem recebe a carteira"
						icone={UserRoundCheck}
						ajuda="Só corretores ativos aparecem aqui."
						vazio="Escolha um corretor"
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
			</div>
		</div>
	)
}
