/**
 * A folha "Lead novo para você" da B02 no celular (task 130.7): quando ela abre, qual envio mostra e por que fecha.
 * Só decide; quem guarda o estado e chama a API é o `useFolhaDoEnvio`. O prazo conta do relógio do servidor
 * (`agoraPeloServidor`), como no painel "Enviados pelo Gerente".
 */

export interface EnvioDaFolha {
	envioId: string
	leadId: string
	expiraEm: Date | string
}

const instante = (valor: Date | string) => (valor instanceof Date ? valor : new Date(valor)).getTime()

/** "3:12". Arredonda para cima: "0:00" só aparece quando o prazo passou. */
export function contagemDoPrazo(expiraEm: Date | string, agora: Date): string {
	const segundos = Math.max(0, Math.ceil((instante(expiraEm) - agora.getTime()) / 1000))
	return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
}

export type PassoDaFolha<E> =
	| { passo: 'nada' }
	| { passo: 'abrir'; envio: E }
	/** `saiu`: a leitura não traz mais o envio, e o prazo não acabou (respondido em outro aparelho, saiu da fila). */
	| { passo: 'fechar'; porque: 'expirou' | 'saiu' | 'respondido' | 'desktop' }

/**
 * O próximo passo da folha. Aberta, ela fica no mesmo envio até ele acabar: trocar o lead debaixo do dedo faria a
 * pessoa aceitar outro. Com a resposta em voo não fecha, nem pelo prazo: quem diz como terminou é a API.
 */
export function passoDaFolha<E extends EnvioDaFolha>({
	aberta,
	vivos,
	fechados,
	encerrados,
	celular,
	respondendo,
	outroDialogo,
	esperandoOAviso,
	agora,
}: {
	aberta: E | null
	/** Os envios no prazo (`enviadosNoPrazo`). */
	vivos: readonly E[]
	/** Fechados sem resposta: seguem no painel até expirar e não reabrem sozinhos. */
	fechados: ReadonlySet<string>
	/** Respondidos por esta tela, ou que a API recusou de vez. */
	encerrados: ReadonlySet<string>
	celular: boolean
	respondendo: boolean
	outroDialogo: boolean
	/** O aviso tocado ainda confere o envio dele: abrir outro agora o trocaria em seguida. */
	esperandoOAviso: boolean
	agora: Date
}): PassoDaFolha<E> {
	if (respondendo) return { passo: 'nada' }
	if (aberta) {
		if (encerrados.has(aberta.envioId)) return { passo: 'fechar', porque: 'respondido' }
		if (instante(aberta.expiraEm) <= agora.getTime()) return { passo: 'fechar', porque: 'expirou' }
		if (!vivos.some(e => e.envioId === aberta.envioId)) return { passo: 'fechar', porque: 'saiu' }
		return celular ? { passo: 'nada' } : { passo: 'fechar', porque: 'desktop' }
	}
	if (!celular || outroDialogo || esperandoOAviso) return { passo: 'nada' }
	const [proximo] = vivos
		.filter(e => !fechados.has(e.envioId) && !encerrados.has(e.envioId))
		.sort((a, b) => instante(a.expiraEm) - instante(b.expiraEm))
	return proximo ? { passo: 'abrir', envio: proximo } : { passo: 'nada' }
}

/**
 * O toque no aviso do envio (`/dwhub/leads?lead=…`). O envio que a leitura não traz pode ter chegado depois dela (o app
 * estava em segundo plano): relê uma vez antes de dizer que acabou.
 */
export function passoDoAviso<E extends EnvioDaFolha>({
	leadId,
	vivos,
	conferido,
	ocupado,
}: {
	leadId: string | null
	vivos: readonly E[]
	/** Uma releitura pedida depois do toque já voltou. */
	conferido: boolean
	/** Uma resposta em voo ou outro diálogo aberto: espera a vez. */
	ocupado: boolean
}): { passo: 'nada' } | { passo: 'conferir' } | { passo: 'acabou' } | { passo: 'abrir'; envio: E } {
	if (!leadId || ocupado) return { passo: 'nada' }
	const envio = vivos.find(e => e.leadId === leadId)
	if (envio) return { passo: 'abrir', envio }
	return conferido ? { passo: 'acabou' } : { passo: 'conferir' }
}
