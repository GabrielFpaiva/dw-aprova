import { Landmark, TriangleAlert, UserRoundCog } from 'lucide-react'
import { Botao } from '../Botao'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { ListaDocumentos, type SituacaoDocumentoLista } from '../ListaDocumentos'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

export interface ProcessoCaixaProps {
	iniciaisUsuario: string
	processo: { titulo: string; iniciais: string; dados: string; situacao: { rotulo: string; tom: TomSelo } }
	etapas: PassoLinhaDoTempo[]
	/** null antes de o correspondente cadastrar a primeira simulação. */
	simulacao: { cadastro: string; valores: { rotulo: string; valor: string }[] } | null
	documentos: { resumo: string; itens: { id: string; nome: string; situacao: SituacaoDocumentoLista }[] }
	aoTrocarCorrespondente?: () => void
	aoCriarPendencia?: () => void
}

/** A08 · Admin — processo Caixa, detalhe (wv05h). */
export function ProcessoCaixa(props: ProcessoCaixaProps) {
	const { processo } = props
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				iniciais: props.iniciaisUsuario,
				temNotificacao: true,
				acao: { rotulo: 'Registrar retorno', icone: Landmark },
			}}
		>
			<CabecalhoEntidade
				iniciais={processo.iniciais}
				nome={processo.titulo}
				dados={processo.dados}
				selo={<Selo tom={processo.situacao.tom}>{processo.situacao.rotulo}</Selo>}
			>
				<Botao variante="secundario" icone={UserRoundCog} aoClicar={props.aoTrocarCorrespondente}>
					Trocar correspondente
				</Botao>
				<Botao variante="primario" icone={TriangleAlert} aoClicar={props.aoCriarPendencia}>
					Criar pendência
				</Botao>
			</CabecalhoEntidade>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						{props.simulacao ? (
							<Painel
								titulo="Simulação"
								subtitulo={props.simulacao.cadastro}
								acao={{ rotulo: 'Nova', href: '#nova-simulacao' }}
							>
								<ListaDados dados={props.simulacao.valores} respiro={8} />
							</Painel>
						) : null}
						<Painel
							titulo="Documentos"
							subtitulo={props.documentos.resumo}
							acao={{ rotulo: 'Abrir', href: '#documentos' }}
							compacto
						>
							<ListaDocumentos documentos={props.documentos.itens} />
						</Painel>
					</>
				}
			>
				<Painel titulo="Etapa bancária" subtitulo="Registro do que foi trocado com a Caixa fora do Hub">
					<LinhaDoTempo passos={props.etapas} />
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
