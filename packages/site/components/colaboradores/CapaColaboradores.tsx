import { Capa } from '@/components/landing/Capa'
import { ABERTURA_COLABORADORES, MIDIA_COLABORADORES } from '@/lib/corretores'
import { emDoisTons } from '@/lib/home'

const TITULO = emDoisTons(ABERTURA_COLABORADORES.titulo, 'Dois caminhos.')

/** A abertura de /colaboradores (pen L04.2). */
export function CapaColaboradores() {
	return (
		<Capa
			id="colaboradores-titulo"
			rotulo={ABERTURA_COLABORADORES.kicker}
			titulo={TITULO}
			frase={ABERTURA_COLABORADORES.frase}
			foto={MIDIA_COLABORADORES}
		/>
	)
}
