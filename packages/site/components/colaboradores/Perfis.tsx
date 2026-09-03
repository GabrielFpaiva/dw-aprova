import { Retrato } from '@/components/colaboradores/Retrato'
import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/**
 * Cena 5 — escolha com quem conversar.
 *
 * No toque, nada depende de hover e o primeiro toque no CTA já abre o destino: sem etapa
 * intermediária escondida, conforme a §5.
 */
export function Perfis() {
	return (
		<section className="cena perfis" data-cena="perfis">
			<h2>{CONVITE_COLABORADORES.tituloPerfis}</h2>

			<div className="perfis-grade">
				{CORRETORES.map(corretor => (
					<article className="perfil" key={corretor.slug}>
						<Retrato
							foto={corretor.fotoRetrato}
							alt={corretor.fotoAlt}
							foco={corretor.focoRetrato}
							iniciais={corretor.iniciais}
						/>
						<h3>{corretor.nome}</h3>
						<p className="cargo">{corretor.cargo}</p>
						<p className="creci">{corretor.creci}</p>
						<p className="frase-pessoal">{corretor.frase}</p>
						<a
							className="btn btn-cta"
							href={conversaCom(corretor)}
							aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
						>
							<IconeZap tamanho={20} />
							Falar com {corretor.primeiroNome}
						</a>
					</article>
				))}
			</div>
		</section>
	)
}
