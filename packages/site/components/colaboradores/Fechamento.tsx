import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/** Fecho: os dois botões com o mesmo peso, conforme a §5. */
export function Fechamento() {
	return (
		<section className="story-final">
			<div className="shell story-final-inner">
				<div>
					<p className="story-kicker">Pronto para começar?</p>
					<h2>{CONVITE_COLABORADORES.tituloFechamento}</h2>
				</div>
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
			</div>
		</section>
	)
}
