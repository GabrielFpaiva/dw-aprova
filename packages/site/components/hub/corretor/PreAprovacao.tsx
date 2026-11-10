import { Check, Eye, FileText, IdCard, LockOpen, Undo2, UserRoundPlus } from 'lucide-react'
import { diaMes } from '@/lib/hub/formatar'
import { estadoDoBloco, linhasDaPreAprovacao, type PreAprovacaoLida } from '@/lib/hub/preAprovacao'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { LinkDeAcao } from '../LinkDeAcao'
import { Selo } from '../Selo'

export interface PreAprovacaoProps {
	leitura: PreAprovacaoLida
	/** O id da linha (ou `recusa`, `liberacao`) em ação: aquele controle gira, e os outros esperam. */
	ocupado?: string | null
	erro?: string
	aoVer: (id: string) => void
	/** O "Aprovar" do desenho só confere (o Gabriel, sobre a #297): o correspondente aprova depois. */
	aoConferir: (id: string) => void
	aoDevolver: (id: string) => void
	aoRecusar: () => void
	aoLiberar: () => void
	/** O cliente sem corretor (J1): o Gerente atribui pelo envio do lead (task 63). */
	aoAtribuirCorretor?: () => void
}

/**
 * O bloco "Pré-aprovação do app" na ficha do cliente (B16, `y2F4k`; recusada, `RhGrt`; task 29, frente 4). O corretor
 * da carteira confere e devolve cada documento da primeira leva (R1); o corretor ou o Gerente recusa; o Gerente libera
 * a recusada depois da conversa (R3).
 *
 * O botão segue o desenho ("Aprovar"), mas a ação só confere: o documento sai com o selo "Conferido" e segue esperando
 * o correspondente aprovar (ruling da 29-G).
 */
export function PreAprovacao({ leitura, ocupado, erro, ...acoes }: PreAprovacaoProps) {
	const estado = estadoDoBloco(leitura)
	if (!estado) return null
	const algumEmAcao = Boolean(ocupado)

	if (estado === 'RECUSADA')
		return (
			<section className="dwhub-painel dwhub-pre-aprovacao" aria-label="Pré-aprovação recusada">
				<header className="dwhub-painel-cabecalho">
					<div className="dwhub-painel-copy dwhub-pre-aprovacao-copy">
						<h2>Pré-aprovação recusada{leitura.recusa ? ` em ${diaMes(leitura.recusa.em)}` : ''}</h2>
						{leitura.recusa ? <p>Motivo: {leitura.recusa.motivo}</p> : null}
					</div>
					<Selo tom="danger">Recusada</Selo>
					{leitura.podeLiberar ? (
						<Botao
							variante="primario"
							icone={LockOpen}
							carregando={ocupado === 'liberacao'}
							aoClicar={acoes.aoLiberar}
						>
							Liberar depois da conversa
						</Botao>
					) : null}
				</header>
				{erro ? (
					<p className="dwhub-erro dwhub-pre-aprovacao-erro" role="alert">
						{erro}
					</p>
				) : null}
			</section>
		)

	const linhas = linhasDaPreAprovacao(leitura)
	return (
		<section className="dwhub-painel dwhub-pre-aprovacao" aria-label="Pré-aprovação do app">
			<header className="dwhub-painel-cabecalho">
				<div className="dwhub-painel-copy">
					<h2>Pré-aprovação do app</h2>
					<p>
						{leitura.semCorretor
							? 'O cliente mandou os documentos pelo app. Atribua um corretor para revisar.'
							: 'O cliente mandou os documentos pelo app. Revise para liberar a negociação.'}
					</p>
				</div>
				{leitura.enviadaEm ? (
					<span className="dwhub-pre-aprovacao-enviada">Enviada em {diaMes(leitura.enviadaEm)}</span>
				) : null}
				{'telefone' in leitura ? (
					<BotaoWhatsApp telefone={leitura.telefone ?? null} de={leitura.nome ?? undefined} />
				) : null}
			</header>
			{linhas.map(linha => (
				<div key={linha.id} className="dwhub-linha-documento">
					<span className="dwhub-icone-tonal" data-tom="fundo" data-tamanho="40">
						{linha.tipo === 'RG_CPF' ? <IdCard size={20} /> : <FileText size={20} />}
					</span>
					<span className="dwhub-linha-interesse-copy">
						<strong>{linha.nome}</strong>
						<span data-devolvido={linha.devolvido || undefined}>{linha.detalhe}</span>
					</span>
					<Selo tom={linha.selo.tom}>{linha.selo.rotulo}</Selo>
					<span className="dwhub-pre-aprovacao-acoes">
						<Botao variante="secundario" baixo icone={Eye} aoClicar={() => acoes.aoVer(linha.id)}>
							Ver
						</Botao>
						{leitura.podeRevisar && linha.revisavel ? (
							<>
								<Botao
									variante="secundario"
									baixo
									icone={Undo2}
									desabilitado={algumEmAcao && ocupado !== linha.id}
									aoClicar={() => acoes.aoDevolver(linha.id)}
								>
									Devolver
								</Botao>
								<Botao
									variante="primario"
									baixo
									icone={Check}
									carregando={ocupado === linha.id}
									desabilitado={algumEmAcao && ocupado !== linha.id}
									aoClicar={() => acoes.aoConferir(linha.id)}
								>
									Aprovar
								</Botao>
							</>
						) : null}
					</span>
				</div>
			))}
			{erro ? (
				<p className="dwhub-erro dwhub-pre-aprovacao-erro" role="alert">
					{erro}
				</p>
			) : null}
			{leitura.podeRecusar || (leitura.semCorretor && acoes.aoAtribuirCorretor) ? (
				<div className="dwhub-pre-aprovacao-pe">
					{leitura.semCorretor && acoes.aoAtribuirCorretor ? (
						<LinkDeAcao icone={UserRoundPlus} aoClicar={acoes.aoAtribuirCorretor}>
							Atribuir corretor
						</LinkDeAcao>
					) : null}
					{leitura.podeRecusar ? (
						<LinkDeAcao tom="danger" carregando={ocupado === 'recusa'} aoClicar={acoes.aoRecusar}>
							Recusar a pré-aprovação
						</LinkDeAcao>
					) : null}
				</div>
			) : null}
		</section>
	)
}
