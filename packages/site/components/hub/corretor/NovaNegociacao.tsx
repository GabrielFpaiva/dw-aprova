import { Check, CircleX, Handshake, Smartphone, TriangleAlert, UserRoundCog } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { UnidadeTomada, type UnidadeTomadaProps } from './UnidadeTomada'

export interface OpcaoDeUnidade {
	interesseId: string
	/** "Reserva do Vale · T2 · 411" */
	unidade: string
	/** "4º andar · 3 quartos · 76 m² · R$ 334.000" */
	detalhe: string
	disponivel: boolean
	/** "Em negociação com outro cliente", quando não dá para escolher. */
	motivo: string | null
	/**
	 * O interesse de antes da task 93, que ainda aponta uma unidade: iniciar por ele tira a unidade do estoque
	 * e encerra os interesses de outros clientes nela. O novo só tem a preferência de andar.
	 */
	comUnidade?: boolean
}

/**
 * O que a confirmação dispara, na ordem em que o pen explica. Task 93 (reunião de 08/10): sem unidade, nada
 * sai do estoque e os interesses de outros clientes no mesmo prédio continuam; só o interesse de antes, com
 * unidade, ainda a tira do estoque (o aviso de cima diz qual dos dois). O pen ainda promete correspondente
 * atribuído e notificação ao cliente aqui; desde a fase 1D a negociação nasce sem correspondente (é a
 * sinalização "documentação anexada" que atribui), e o app só mostra a etapa (anexo B, item 49).
 */
const PASSOS = [
	{
		icone: Handshake,
		titulo: 'A negociação começa',
		detalhe: 'O interesse escolhido vira a negociação do cliente',
	},
	{
		icone: CircleX,
		titulo: 'Os outros interesses são encerrados',
		detalhe: null,
	},
	{
		icone: UserRoundCog,
		titulo: 'O correspondente entra depois',
		detalhe: 'É atribuído quando você sinalizar a documentação anexada',
	},
	{
		icone: Smartphone,
		titulo: 'O cliente vê a etapa no app',
		detalhe: 'Negociação iniciada aparece quando ele abrir o app',
	},
] as const

export interface NovaNegociacaoProps {
	iniciais: string
	cliente: string
	opcoes: OpcaoDeUnidade[]
	/** O interesse marcado; null enquanto ninguém escolheu. */
	escolhido: string | null
	confirmando?: boolean
	/** Aberta, vira a B12: alguém bloqueou a unidade antes. */
	tomada?: UnidadeTomadaProps
	aoEscolher?: (interesseId: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

/** B07 · Corretor — iniciar negociação (rvS1t). */
export function NovaNegociacao(props: NovaNegociacaoProps) {
	const marcado = props.opcoes.find(o => o.interesseId === props.escolhido)
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'clientes',
				iniciais: props.iniciais,
				acao:
					marcado?.disponivel && !props.confirmando && props.aoConfirmar
						? { rotulo: 'Iniciar negociação', icone: Handshake, aoClicar: props.aoConfirmar }
						: {
								rotulo: 'Iniciar negociação',
								icone: Handshake,
								desabilitado: true,
								// Bloqueando, o desligado já fala por si — nada de dica com uma causa que já passou.
								dica: props.confirmando
									? undefined
									: !marcado
										? 'Escolha o imóvel primeiro'
										: 'Este imóvel não está disponível',
							},
			}}
		>
			<Cabecalho titulo="Iniciar negociação" subtitulo={`${props.cliente} · escolha o imóvel do interesse`} />
			<p className="dwhub-regra" data-tom="warn">
				<TriangleAlert size={19} />
				<span>
					{marcado?.comUnidade
						? 'Ao confirmar, a unidade sai do estoque, e os outros interesses nela e os outros interesses deste cliente são encerrados como Não selecionados. Desfazer depois depende do Gerente.'
						: 'Ao confirmar, os outros interesses deste cliente são encerrados como Não selecionados. Nada sai do estoque: o andar é a preferência do cliente, e o valor é o do empreendimento.'}
				</span>
			</p>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="O que acontece agora">
							<div className="dwhub-lista">
								{PASSOS.map(passo => (
									<div key={passo.titulo} className="dwhub-linha-acao" data-respiro="13">
										<span className="dwhub-icone-tonal" data-tom="navy" data-tamanho="32">
											<passo.icone size={16} />
										</span>
										<span className="dwhub-linha-acao-copy">
											<strong>{passo.titulo}</strong>
											<span>
												{passo.detalhe ?? 'Os outros interesses deste cliente recebem Não selecionado'}
											</span>
										</span>
									</div>
								))}
							</div>
						</Painel>
						<div className="dwhub-acoes-lado-a-lado">
							<Botao variante="secundario" aoClicar={props.aoVoltar}>
								Voltar
							</Botao>
							<Botao
								variante="primario"
								icone={Handshake}
								desabilitado={!marcado?.disponivel || props.confirmando}
								aoClicar={props.aoConfirmar}
							>
								{props.confirmando ? 'Iniciando…' : 'Iniciar negociação'}
							</Botao>
						</div>
					</>
				}
			>
				<Painel
					titulo="Escolha o imóvel"
					subtitulo="Interesses ativos deste cliente"
					acao={{ rotulo: 'Ver estoque completo', href: '/dwhub/imoveis' }}
				>
					<div className="dwhub-lista">
						{props.opcoes.map(opcao => (
							<label
								key={opcao.interesseId}
								className="dwhub-opcao-unidade"
								data-slot="opcao"
								data-escolhida={opcao.interesseId === props.escolhido || undefined}
							>
								<input
									type="radio"
									name="unidade"
									value={opcao.interesseId}
									checked={opcao.interesseId === props.escolhido}
									disabled={!opcao.disponivel}
									onChange={() => props.aoEscolher?.(opcao.interesseId)}
								/>
								<span className="dwhub-opcao-marca">
									{opcao.interesseId === props.escolhido ? <Check size={12} strokeWidth={3} /> : null}
								</span>
								<span className="dwhub-opcao-copy">
									<strong>{opcao.unidade}</strong>
									<span>{opcao.detalhe}</span>
								</span>
								<Selo tom={opcao.disponivel ? 'green' : 'danger'}>{opcao.motivo ?? 'Disponível'}</Selo>
							</label>
						))}
					</div>
				</Painel>
			</Colunas>
			<AnimatePresence>{props.tomada ? <UnidadeTomada {...props.tomada} /> : null}</AnimatePresence>
		</TelaHub>
	)
}
