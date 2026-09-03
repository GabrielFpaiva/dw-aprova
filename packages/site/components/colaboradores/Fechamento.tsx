import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/** Cena 6 — os dois botões com o mesmo peso, conforme a §5. */
export function Fechamento() {
	return (
		<section className="cena fechamento" data-cena="fechamento">
			<h2>{CONVITE_COLABORADORES.tituloFechamento}</h2>
			<div className="fechamento-acoes">
				{CORRETORES.map(corretor => (
					<a
						className="btn btn-cta"
						href={conversaCom(corretor)}
						aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
						key={corretor.slug}
					>
						<IconeZap tamanho={20} />
						Falar com {corretor.primeiroNome}
					</a>
				))}
			</div>
		</section>
	)
}
