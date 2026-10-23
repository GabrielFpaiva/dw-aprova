import type { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { escolherCorrespondente, segueNaFila } from '@equipe/usecases/EscolherCorrespondente'
import { PreAnalise } from '@pre-analise/entities'
import type { PreAnaliseRepository } from '@pre-analise/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'
import { fatosDaPreAnalise, type RepositoriosDosFatos } from './fatosDaPreAnalise'
import { decidirPreAnalise, preAnaliseAberta } from './preAnaliseAberta'

export interface RepositoriosDaReavaliacao extends RepositoriosDosFatos {
	preAnalises: PreAnaliseRepository
	usuarios: UsuarioRepository
	processosDoCorrespondente: ProcessosDoCorrespondente
}

/**
 * Quem tinha e quem ficou com o **acesso** da pré-análise nesta chamada: o correspondente dela enquanto aberta, nulo
 * quando ela não existe, está encerrada ou é órfã. É o que a trilha (E-12) e o aviso da troca (E-10) leem: antes
 * diferente de depois é troca; reabrir com o mesmo é troca (ele volta a ter acesso).
 *
 * `ficouOrfa`: esta chamada deixou a pré-análise aberta sem correspondente (abriu ou reabriu sem ninguém disponível).
 * A órfã que já era órfã e segue igual não conta: o aviso ao Gerente é do nascimento (E-3b).
 */
export interface TrocaDaPreAnalise {
	correspondenteAntes: string | null
	correspondenteDepois: string | null
	ficouOrfa: boolean
}

/** A troca como a trilha grava (`TROCA_DA_PRE_ANALISE`, E-12): `ficouOrfa` só quando verdadeiro. */
export interface TrocaNaTrilha {
	correspondenteAntes: string | null
	correspondenteDepois: string | null
	ficouOrfa?: true
}

/**
 * O que vai aos `dados` da ação: quem tinha e quem ficou com o acesso, e a órfã que nasceu nesta chamada. É o sinal
 * que o aviso aos Gerentes lê (E-3b, `shared/notificacao/regras.ts`): sem ele, "nasceu órfã agora" e "já era órfã"
 * seriam o mesmo `null → null`, e o aviso repetiria a cada documento confirmado.
 */
export const trocaNaTrilha = (troca: TrocaDaPreAnalise): TrocaNaTrilha => ({
	correspondenteAntes: troca.correspondenteAntes,
	correspondenteDepois: troca.correspondenteDepois,
	...(troca.ficouOrfa ? { ficouOrfa: true as const } : {}),
})

const comAcesso = (pa: PreAnalise | null): string | null => (pa?.aberta ? pa.correspondenteId : null)

const semTroca = (pa: PreAnalise | null): TrocaDaPreAnalise => ({
	correspondenteAntes: comAcesso(pa),
	correspondenteDepois: comAcesso(pa),
	ficouOrfa: false,
})

export interface OpcoesDaReavaliacao {
	/**
	 * Se a jornada estava em EM_ANALISE **antes** da transição de quem chama. Quando vem, substitui a jornada lida do
	 * banco na decisão de nascer (`decidirPreAnalise`). A escrita que muda a jornada (a conferência que fecha a leva, a
	 * devolução, a decisão do correspondente) reavalia depois de gravar o estado novo: sem isto, o cliente de dado velho
	 * (E-13), em EM_ANALISE sem linha, seria lido já em APROVADA/CONTA_LIBERADA/PENDENTE e nunca ganharia a pré-análise
	 * (review do 19551063). Sem a opção, vale a jornada lida.
	 */
	jornadaEstavaEmAnalise?: boolean
}

/**
 * A única função que as escritas da lista do E-4 chamam, dentro da transação delas e antes do `auditar`. Nunca lança
 * por falta de correspondente: sem ninguém disponível, a pré-análise fica órfã (E-3b).
 *
 * Na ordem da E-9 (`usuario` sempre antes de `pre_analise`, e a `pre_analise` por último):
 * 1. lê a pré-análise sem trava, e os fatos (`fatosDaPreAnalise`);
 * 2. decide (`decidirPreAnalise`); na reabertura de quem tinha correspondente, confere se ele segue na fila com
 *    `for share` na linha dele (a saída dele espera, ou chegou antes e ele não segue);
 * 3. se precisa escolher (abrir, reabrir sem o mesmo, ou dar dono à órfã aberta — E-3, mantida na E-3b), escolhe
 *    (`escolherCorrespondente`, que trava o escolhido com `for share`); a órfã sem ninguém disponível fica como está;
 * 4. trava a pré-análise **sempre que ela existe**, até quando a decisão foi `NADA`, relê os fatos e **decide de novo**
 *    com a linha travada. Os fatos moram em outros agregados (documento, processo, usuário): uma escrita que commitou
 *    entre a leitura e a trava muda o que a pré-análise deve ser sem mudar a linha lida. Sem a segunda passada, a
 *    sinalização que leu a pré-análise encerrada decidia `NADA` sem travar enquanto o reenvio a reabria (alcance
 *    duplo, C-E4), e a abertura do processo que leu a aberta com X desistia de encerrar porque a saída de X a deixou
 *    órfã no meio (review da branch da task 106.5);
 * 5. grava o que a segunda passada decidiu, sem ler `usuario` depois da trava (E-9): encerrar e nada valem direto;
 *    reabrir escolhendo e dar dono à órfã usam o escolhido no passo 3, se houve escolha; reabrir com o mesmo, só se a
 *    linha travada ainda tem o correspondente que o passo 2 travou. Se a segunda passada pede alguém que a primeira
 *    não travou, a linha fica como está, e a próxima escrita da lista do E-4 a cura.
 *
 * Sem linha, cria (E-4, E-13) pelo `criarSeAusente`: se outra transação criou no meio, a dela fica.
 */
export async function reavaliarPreAnalise(
	repos: RepositoriosDaReavaliacao,
	clienteId: string,
	tx: Transaction,
	agora: Date = new Date(),
	opcoes: OpcoesDaReavaliacao = {},
): Promise<TrocaDaPreAnalise> {
	const lerFatos = async () => {
		const lidos = await fatosDaPreAnalise(repos, clienteId, tx)
		return opcoes.jornadaEstavaEmAnalise === undefined
			? lidos
			: { ...lidos, jornadaEmAnalise: opcoes.jornadaEstavaEmAnalise }
	}
	const escolher = () =>
		escolherCorrespondente(
			{
				usuarios: repos.usuarios,
				processos: repos.processosDoCorrespondente,
				preAnalises: repos.preAnalises,
			},
			{},
			tx,
		)

	// Passada 1: sem trava na `pre_analise`.
	const lida = await repos.preAnalises.findDoCliente(clienteId, tx)
	const fatos = await lerFatos()
	const deveEstarAberta = preAnaliseAberta(fatos)

	const anterior = lida !== null && !lida.aberta && deveEstarAberta ? lida.correspondenteId : null
	const oMesmoSegue = anterior !== null && (await segueNaFila(repos.usuarios, anterior, tx))
	const decisao = decidirPreAnalise(
		lida && { aberta: lida.aberta, correspondenteId: lida.correspondenteId },
		deveEstarAberta,
		oMesmoSegue,
		fatos.jornadaEmAnalise,
	)

	if (lida === null) {
		if (decisao !== 'ABRIR') return semTroca(null)
		const escolhido = await escolher()
		const nova = PreAnalise.abrir({ clienteId, correspondenteId: escolhido, agora })
		if (!(await repos.preAnalises.criarSeAusente(nova, tx))) {
			return semTroca(await repos.preAnalises.findDoClienteForUpdate(clienteId, tx))
		}
		return { correspondenteAntes: null, correspondenteDepois: escolhido, ficouOrfa: escolhido === null }
	}

	const escolheu = decisao === 'REABRIR_ESCOLHENDO' || decisao === 'ATRIBUIR_ORFA'
	const escolhido = escolheu ? await escolher() : null

	// Passada 2: a linha travada e os fatos relidos depois da trava.
	const travada = await repos.preAnalises.findDoClienteForUpdate(clienteId, tx)
	if (travada === null) return semTroca(null)
	const fatosNaTrava = await lerFatos()
	const decisaoNaTrava = decidirPreAnalise(
		{ aberta: travada.aberta, correspondenteId: travada.correspondenteId },
		preAnaliseAberta(fatosNaTrava),
		oMesmoSegue && travada.correspondenteId === anterior,
		fatosNaTrava.jornadaEmAnalise,
	)

	const antes = comAcesso(travada)
	if (decisaoNaTrava === 'ENCERRAR') travada.encerrar(agora)
	else if (decisaoNaTrava === 'REABRIR_COM_O_MESMO') travada.reabrir(anterior, agora)
	else if (decisaoNaTrava === 'REABRIR_ESCOLHENDO' && escolheu) travada.reabrir(escolhido, agora)
	else if (decisaoNaTrava === 'ATRIBUIR_ORFA' && escolhido !== null) travada.atribuir(escolhido)
	// `NADA`, ou a segunda passada pede alguém que a primeira não escolheu (nem travou): fica como está.
	else return semTroca(travada)
	await repos.preAnalises.save(travada, tx)

	const depois = comAcesso(travada)
	return {
		correspondenteAntes: antes,
		correspondenteDepois: depois,
		ficouOrfa: travada.aberta && depois === null,
	}
}
