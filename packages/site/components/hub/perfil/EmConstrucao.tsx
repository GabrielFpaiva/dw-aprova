import { ArrowLeft, Ticket } from 'lucide-react'
import { ehProducao } from '@/lib/hub/ambiente'
import { type IdDaPendencia, type Pendencia, pendenciaPorId, urlDaTask } from '@/lib/hub/pendencias'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import type { NavbarProps } from '../Navbar'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'

type ItemDaLista = Pendencia & { id: string }

/** O que só a equipe vê: as telas, o que falta e a task (ou o aviso de que não há). */
function Detalhe({ p }: { p: ItemDaLista }) {
	return (
		<>
			<div className="dwhub-em-construcao-detalhe">
				<p>Telas: {p.telas.join(', ')}</p>
				<p>O que falta: {p.falta}</p>
			</div>
			{p.task ? (
				<a href={urlDaTask(p.task)} target="_blank" rel="noreferrer" className="dwhub-link" data-tom="info">
					Task no ClickUp · {p.task}
				</a>
			) : (
				<Nota tom="navy" icone={Ticket}>
					Sem task ainda. Crie uma e registre em lib/hub/pendencias.ts.
				</Nota>
			)}
		</>
	)
}

/** G06 · Ainda não implementado. Em produção, só o texto amigável (spec, decisão 4). */
export function EmConstrucao(props: {
	navbar: NavbarProps
	pendencia: ItemDaLista | null
	idPedido: string
	producao: boolean
	aoVoltar?: () => void
}) {
	return (
		<TelaHub navbar={props.navbar}>
			<Cabecalho titulo="Ainda não implementado" subtitulo="Esta parte do Hub ainda está sendo construída" />
			<Painel titulo={props.pendencia?.titulo ?? 'Esta função'}>
				<div className="dwhub-em-construcao">
					<p>Quando ela ficar pronta, este botão passa a funcionar.</p>
					{!props.producao && props.pendencia ? <Detalhe p={props.pendencia} /> : null}
					{!props.producao && !props.pendencia ? <p>Função desconhecida: {props.idPedido}</p> : null}
					<Botao variante="secundario" icone={ArrowLeft} aoClicar={props.aoVoltar}>
						Voltar
					</Botao>
				</div>
			</Painel>
		</TelaHub>
	)
}

/** G06.1 · O que falta construir: as sem task primeiro (a ordem vem de `pendenciasEmOrdem`). */
export function ListaDoQueFalta(props: {
	navbar: NavbarProps
	itens: ItemDaLista[]
	total?: number
	semTask?: number
}) {
	const total = props.total ?? props.itens.length
	const semTask = props.semTask ?? props.itens.filter(i => i.task === null).length
	return (
		<TelaHub navbar={props.navbar}>
			<Cabecalho titulo="O que falta construir" subtitulo={`${total} itens · ${semTask} sem task`} />
			<Painel titulo="Funções ainda não construídas" subtitulo="O que o Hub promete e ainda não faz">
				{props.itens.map(p => (
					<div key={p.id} className="dwhub-em-construcao-linha">
						<div className="dwhub-em-construcao">
							<strong>{p.titulo}</strong>
							<p>
								{p.telas.join(', ')} · {p.falta}
							</p>
						</div>
						{p.talvezRemover ? <Selo tom="neutro">Talvez remover</Selo> : null}
						{p.task ? (
							<a href={urlDaTask(p.task)} target="_blank" rel="noreferrer">
								<Selo tom="info">{p.task}</Selo>
							</a>
						) : (
							<Selo tom="danger">Sem task</Selo>
						)}
					</div>
				))}
			</Painel>
		</TelaHub>
	)
}

/** Para aba ou painel sem conteúdo: o mesmo aviso, sem sair da tela. */
export function AvisoEmConstrucao({
	id,
	producao = ehProducao(),
	avulso = true,
}: {
	id: IdDaPendencia
	producao?: boolean
	/** Falso quando já está dentro de um `Painel`: sem cartão próprio, para não aninhar dois. */
	avulso?: boolean
}) {
	const p = pendenciaPorId(id)
	return (
		<div className="dwhub-em-construcao" data-avulso={avulso || undefined} data-slot="em-construcao">
			<p>Esta parte ainda está sendo construída.</p>
			{!producao && p ? <Detalhe p={p} /> : null}
		</div>
	)
}
