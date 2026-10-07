import { Capa } from '@/components/landing/Capa'
import { DoisTons } from '@/components/landing/DoisTons'
import { FechoDaRota } from '@/components/landing/FechoDaRota'
import { conversaNoWhatsapp, WHATSAPP } from '@/lib/conteudo'
import { CONVITE_DUVIDAS, DUVIDAS, MIDIA_DUVIDAS, TOPO_DUVIDAS } from '@/lib/duvidas'
import { emDoisTons } from '@/lib/home'

const TITULO = emDoisTons(TOPO_DUVIDAS.titulo, 'Comprar seu imóvel')
const TITULO_PERGUNTAS = emDoisTons('As dez que mais recebemos', 'As dez que')

/** A abertura de /duvidas (pen L05.2). */
export function CapaDuvidas() {
	return (
		<Capa
			id="duvidas-titulo"
			rotulo={TOPO_DUVIDAS.eyebrow}
			titulo={TITULO}
			frase={TOPO_DUVIDAS.apoio}
			foto={MIDIA_DUVIDAS}
		/>
	)
}

/**
 * As dez perguntas (pen L05.3), numeradas e sem caixa, em duas colunas. As respostas ficam
 * abertas, sem `<details>`: esconder resposta atrás de clique cobra um gesto de quem só quer saber
 * se precisa dar entrada.
 */
export function Perguntas() {
	return (
		<section id="perguntas" className="lp-banda" aria-labelledby="perguntas-titulo">
			<div className="lp-dentro lp-perguntas lp-revela">
				<p className="lp-rotulo">Sem jargão</p>
				<DoisTons texto={TITULO_PERGUNTAS} id="perguntas-titulo" />
				<div className="lp-itens lp-itens-2">
					{DUVIDAS.map((duvida, i) => (
						<article className="lp-item" key={duvida.id}>
							<span className="lp-item-numero">{String(i + 1).padStart(2, '0')}</span>
							<h3>{duvida.pergunta}</h3>
							<p>{duvida.resposta}</p>
						</article>
					))}
				</div>
			</div>
		</section>
	)
}

/** O fecho navy de /duvidas (pen L05.4), com a mensagem aprovada. */
export function FechoDuvidas() {
	return (
		<FechoDaRota
			rotulo={CONVITE_DUVIDAS.titulo}
			titulo={CONVITE_DUVIDAS.texto}
			acao={CONVITE_DUVIDAS.acao}
			href={conversaNoWhatsapp(WHATSAPP, CONVITE_DUVIDAS.mensagem)}
		/>
	)
}
