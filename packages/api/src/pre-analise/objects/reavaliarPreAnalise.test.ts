import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { DrizzleDocumentoRepository } from '@documento/repositories'
import { DrizzleProcessosDoCorrespondente, DrizzleUsuarioRepository } from '@equipe/repositories'
import { DrizzleProcessoCaixaRepository } from '@financiamento/repositories'
import { DrizzleJornadaRepository } from '@jornada/repositories'
import { DrizzleNegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { db } from '@shared/db/drizzle'
import { jornada, preAnalise, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import {
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { fatosDaPreAnalise } from './fatosDaPreAnalise'
import { reavaliarPreAnalise } from './reavaliarPreAnalise'

const ONTEM = new Date('2026-10-21T12:00:00Z')
const HOJE = new Date('2026-10-22T12:00:00Z')

const fatos = {
	documentos: new DrizzleDocumentoRepository(),
	negociacoes: new DrizzleNegociacaoRepository(),
	processosCaixa: new DrizzleProcessoCaixaRepository(),
	jornadas: new DrizzleJornadaRepository(),
}

const repos = (preAnalises = new DrizzlePreAnaliseRepository()) => ({
	...fatos,
	preAnalises,
	usuarios: new DrizzleUsuarioRepository(),
	processosDoCorrespondente: new DrizzleProcessosDoCorrespondente(),
})

const aguardando = (clienteId: string, dados: Partial<Parameters<typeof criarDocumento>[0]> = {}) =>
	criarDocumento({ clienteId, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO', ...dados })

/** O que a entidade exige do documento decidido: revisor e data. */
const revisado = { revisadoPor: CORRETOR_ID, revisadoEm: ONTEM }

const comJornada = (clienteId: string, estado: string) =>
	db.insert(jornada).values({ id: randomUUID(), clienteId, estado })

const negociacaoDo = async (clienteId: string, correspondenteId: string | null) => {
	const emp = await criarEmpreendimento()
	const u = await criarUnidade(emp.id)
	return criarNegociacao({
		clienteId,
		unidadeId: u.id,
		corretorId: CORRETOR_ID,
		correspondenteId,
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
	})
}

const indisponivel = (id: string) => db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, id))

const gravada = async (clienteId: string) => {
	const [linha] = await db.select().from(preAnalise).where(eq(preAnalise.clienteId, clienteId))
	return linha ?? null
}

const reavaliar = (clienteId: string, preAnalises?: DrizzlePreAnaliseRepository) =>
	db.transaction(tx => reavaliarPreAnalise(repos(preAnalises), clienteId, tx, HOJE))

describe('pré-análise: fatos e reavaliação · Postgres', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
	})
	afterAll(() => bed.destroy())

	describe('fatosDaPreAnalise', () => {
		const ler = (clienteId: string) => db.transaction(tx => fatosDaPreAnalise(fatos, clienteId, tx))

		it('cliente sem nada: os fatos todos falsos', async () => {
			const c = (await criarCliente()).id

			expect(await ler(c)).toEqual({
				documentoAguardando: false,
				negociacaoComCorrespondente: false,
				processoAberto: false,
				jornadaRecusada: false,
				jornadaEmAnalise: false,
			})
		})

		it('documento aguardando: só o do onboarding (sem negociação, do app) conta', async () => {
			const semNada = (await criarCliente()).id
			const n = await negociacaoDo(semNada, null)
			await aguardando(semNada, { negociacaoId: n.id })
			await aguardando(semNada, { origem: 'WHATSAPP' })
			await aguardando(semNada, { situacao: 'APROVADO', ...revisado })
			await aguardando(semNada, {
				tipo: 'CONTRACHEQUE',
				situacao: 'DEVOLVIDO',
				motivoDevolucao: 'ilegível',
				...revisado,
			})
			expect((await ler(semNada)).documentoAguardando).toBe(false)

			const comOnboarding = (await criarCliente()).id
			await aguardando(comOnboarding)
			expect((await ler(comOnboarding)).documentoAguardando).toBe(true)
		})

		it('negociação ativa: só conta com correspondente', async () => {
			const sem = (await criarCliente()).id
			await negociacaoDo(sem, null)
			expect((await ler(sem)).negociacaoComCorrespondente).toBe(false)

			const com = (await criarCliente()).id
			await negociacaoDo(com, (await criarCorrespondente()).id)
			expect((await ler(com)).negociacaoComCorrespondente).toBe(true)
		})

		it('processo: só o vivo conta como aberto', async () => {
			const vivo = (await criarCliente()).id
			await criarProcesso({ negociacaoId: (await negociacaoDo(vivo, null)).id, abertoPor: CORRETOR_ID })
			expect((await ler(vivo)).processoAberto).toBe(true)

			const encerrado = (await criarCliente()).id
			await criarProcesso({
				negociacaoId: (await negociacaoDo(encerrado, null)).id,
				abertoPor: CORRETOR_ID,
				etapa: 'CANCELADO',
				encerradoEm: new Date(),
			})
			expect((await ler(encerrado)).processoAberto).toBe(false)
		})

		it('jornada: recusada só na RECUSADA, em análise só na EM_ANALISE', async () => {
			const recusada = (await criarCliente()).id
			await comJornada(recusada, 'RECUSADA')
			expect(await ler(recusada)).toMatchObject({ jornadaRecusada: true, jornadaEmAnalise: false })

			const emAnalise = (await criarCliente()).id
			await comJornada(emAnalise, 'EM_ANALISE')
			expect(await ler(emAnalise)).toMatchObject({ jornadaRecusada: false, jornadaEmAnalise: true })

			const antesDoEnvio = (await criarCliente()).id
			await comJornada(antesDoEnvio, 'IDENTIDADE_CONFIRMADA')
			expect(await ler(antesDoEnvio)).toMatchObject({ jornadaRecusada: false, jornadaEmAnalise: false })
		})
	})

	describe('reavaliarPreAnalise', () => {
		it('sem linha, documento aguardando e a jornada em EM_ANALISE: abre com o escolhido, e a troca diz quem ganhou o acesso', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'EM_ANALISE')

			const troca = await reavaliar(c)

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: X, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(X)
			expect(linha?.encerradaEm).toBeNull()
			expect(linha?.abertaEm).toEqual(HOJE)
			expect(linha?.reaberturas).toBe(0)
		})

		it('sem linha e nada aguardando: não grava nada', async () => {
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await comJornada(c, 'EM_ANALISE')

			const troca = await reavaliar(c)

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: false })
			expect(await gravada(c)).toBeNull()
		})

		/**
		 * A pré-análise nasce no primeiro envio (E-4): o RG que a identidade deixa aguardando com a jornada em
		 * IDENTIDADE_CONFIRMADA não dá alcance ao correspondente antes de o cliente enviar (LGPD).
		 */
		it('sem linha e documento aguardando, mas antes do envio: não cria', async () => {
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'IDENTIDADE_CONFIRMADA')

			const troca = await reavaliar(c)

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: false })
			expect(await gravada(c)).toBeNull()
		})

		/**
		 * Review do 19551063: a escrita que muda a jornada (a conferência que fecha a leva, a devolução, a decisão do
		 * correspondente) reavalia depois de gravar o estado novo. O cliente de dado velho (E-13), em EM_ANALISE sem
		 * linha, já está em CONTA_LIBERADA quando a reavaliação lê a jornada: quem chama diz o estado de antes.
		 */
		it('sem linha, jornada já CONTA_LIBERADA, mas o chamador diz que estava em EM_ANALISE: cria', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'CONTA_LIBERADA')

			const troca = await db.transaction(tx =>
				reavaliarPreAnalise(repos(), c, tx, HOJE, { jornadaEstavaEmAnalise: true }),
			)

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: X, ficouOrfa: false })
			expect((await gravada(c))?.correspondenteId).toBe(X)
		})

		it('sem linha, jornada já CONTA_LIBERADA e sem a opção: não cria', async () => {
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'CONTA_LIBERADA')

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: null,
				ficouOrfa: false,
			})
			expect(await gravada(c)).toBeNull()
		})

		it('a opção falsa também vale: jornada em EM_ANALISE no banco, mas o chamador diz que não estava, não cria', async () => {
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'EM_ANALISE')

			await db.transaction(tx => reavaliarPreAnalise(repos(), c, tx, HOJE, { jornadaEstavaEmAnalise: false }))

			expect(await gravada(c)).toBeNull()
		})

		it('sem ninguém disponível: abre órfã, sem lançar (E-3b)', async () => {
			await indisponivel((await criarCorrespondente()).id)
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'EM_ANALISE')

			const troca = await reavaliar(c)

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true })
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBeNull()
			expect(linha?.encerradaEm).toBeNull()
		})

		it('aberta e o documento decidido: encerra guardando o correspondente', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c, { situacao: 'APROVADO', ...revisado })
			await new DrizzlePreAnaliseRepository().save(
				PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: ONTEM }),
			)

			const troca = await reavaliar(c)

			expect(troca).toEqual({ correspondenteAntes: X, correspondenteDepois: null, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.encerradaEm).toEqual(HOJE)
			expect(linha?.correspondenteId).toBe(X)
		})

		it('aberta e a jornada recusada: encerra', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'RECUSADA')
			await new DrizzlePreAnaliseRepository().save(
				PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: ONTEM }),
			)

			expect((await reavaliar(c)).correspondenteDepois).toBeNull()
			expect((await gravada(c))?.encerradaEm).toEqual(HOJE)
		})

		it('aberta e a negociação ganhou correspondente: encerra, sem alcance duplo', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await negociacaoDo(c, X)
			await new DrizzlePreAnaliseRepository().save(
				PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: ONTEM }),
			)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: X,
				correspondenteDepois: null,
				ficouOrfa: false,
			})
		})

		it('aberta e segue aberta: nada muda, sem troca', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			const pa = PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: ONTEM })
			await new DrizzlePreAnaliseRepository().save(pa)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: X,
				correspondenteDepois: X,
				ficouOrfa: false,
			})
			expect((await gravada(c))?.abertaEm).toEqual(ONTEM)
		})

		const orfaAberta = (c: string) =>
			new DrizzlePreAnaliseRepository().save(
				PreAnalise.abrir({ clienteId: c, correspondenteId: null, agora: ONTEM }),
			)

		it('aberta órfã e alguém disponível: ganha dono, sem reabrir nem recontar a espera', async () => {
			const X = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await orfaAberta(c)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: X,
				ficouOrfa: false,
			})
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(X)
			expect(linha?.abertaEm).toEqual(ONTEM)
			expect(linha?.reaberturas).toBe(0)
		})

		it('aberta órfã e ninguém disponível: segue órfã, sem lançar e sem contar como órfã nova', async () => {
			await indisponivel((await criarCorrespondente()).id)
			const c = (await criarCliente()).id
			await aguardando(c)
			await orfaAberta(c)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: null,
				ficouOrfa: false,
			})
			expect((await gravada(c))?.correspondenteId).toBeNull()
		})

		/**
		 * O Gerente atribui a órfã a X à mão (E-3b, `AtribuirPreAnalise`) entre a leitura e a trava; a reavaliação
		 * escolheu Y. A escrita da atribuição aqui é a linha direta, numa transação de fora.
		 */
		it('órfã aberta: o Gerente atribuiu entre a leitura e a trava, a reavaliação não sobrescreve', async () => {
			const X = (await criarCorrespondente()).id
			// Y é o único disponível na hora da escolha
			await criarCorrespondente()
			await indisponivel(X)
			const c = (await criarCliente()).id
			await aguardando(c)
			await orfaAberta(c)

			class PortaNoMeio extends DrizzlePreAnaliseRepository {
				override async findDoClienteForUpdate(clienteId: string, tx: Transaction) {
					await db.update(preAnalise).set({ correspondenteId: X }).where(eq(preAnalise.clienteId, clienteId))
					return super.findDoClienteForUpdate(clienteId, tx)
				}
			}

			const troca = await reavaliar(c, new PortaNoMeio())

			expect(troca).toEqual({ correspondenteAntes: X, correspondenteDepois: X, ficouOrfa: false })
			expect((await gravada(c))?.correspondenteId).toBe(X)
		})

		const encerradaCom = async (c: string, correspondenteId: string | null) => {
			const pa = PreAnalise.abrir({ clienteId: c, correspondenteId, agora: ONTEM })
			pa.encerrar(ONTEM)
			await new DrizzlePreAnaliseRepository().save(pa)
		}

		it('encerrada, documento aguardando de novo e o mesmo disponível: reabre com ele e conta a reabertura', async () => {
			const X = (await criarCorrespondente()).id
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await aguardando(c)
			await encerradaCom(c, X)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: X,
				ficouOrfa: false,
			})
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(X)
			expect(linha?.encerradaEm).toBeNull()
			expect(linha?.abertaEm).toEqual(HOJE)
			expect(linha?.reaberturas).toBe(1)
		})

		it('encerrada e o de antes saiu da fila: reabre escolhendo outro', async () => {
			const X = (await criarCorrespondente()).id
			const Y = (await criarCorrespondente()).id
			await indisponivel(X)
			const c = (await criarCliente()).id
			await aguardando(c)
			await encerradaCom(c, X)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: Y,
				ficouOrfa: false,
			})
			expect((await gravada(c))?.reaberturas).toBe(1)
		})

		it('encerrada e ninguém disponível: reabre órfã', async () => {
			const X = (await criarCorrespondente()).id
			await indisponivel(X)
			const c = (await criarCliente()).id
			await aguardando(c)
			await encerradaCom(c, X)

			expect(await reavaliar(c)).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: null,
				ficouOrfa: true,
			})
			const linha = await gravada(c)
			expect(linha?.encerradaEm).toBeNull()
			expect(linha?.correspondenteId).toBeNull()
		})

		/**
		 * A segunda passada da E-9: entre a leitura sem trava e a trava, outra transação (a porta de X puxando a órfã,
		 * E-3b) deu a pré-análise a X. A reavaliação, que tinha escolhido Y, decide de novo sob a trava e não sobrescreve.
		 */
		it('a pré-análise ganhou outro correspondente entre a leitura e a trava: não sobrescreve', async () => {
			const X = (await criarCorrespondente()).id
			// Y é o único disponível: a reavaliação o escolhe antes de travar
			await criarCorrespondente()
			await indisponivel(X)
			const c = (await criarCliente()).id
			await aguardando(c)
			await encerradaCom(c, null)

			class OutraTransacaoNoMeio extends DrizzlePreAnaliseRepository {
				override async findDoClienteForUpdate(clienteId: string, tx: Transaction) {
					await db
						.update(preAnalise)
						.set({ correspondenteId: X, encerradaEm: null })
						.where(eq(preAnalise.clienteId, clienteId))
					return super.findDoClienteForUpdate(clienteId, tx)
				}
			}

			const troca = await reavaliar(c, new OutraTransacaoNoMeio())

			expect(troca).toEqual({ correspondenteAntes: X, correspondenteDepois: X, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(X)
			expect(linha?.reaberturas).toBe(0)
		})

		/**
		 * E-9, emenda de 22/10: a reabertura com o mesmo usa só quem a primeira passada travou (`segueNaFila`). Entre a
		 * leitura (encerrada com X, que segue) e a trava, outra escrita deixou a encerrada com W: a segunda passada pede
		 * escolher, a primeira não escolheu ninguém, e ler `usuario` depois da `pre_analise` inverteria a ordem. Fica como
		 * está; a próxima escrita da lista do E-4 a cura.
		 */
		it('encerrada com X, e com W na trava: não reabre com X nem escolhe depois da trava', async () => {
			const X = (await criarCorrespondente()).id
			const W = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c)
			await encerradaCom(c, X)

			class TrocouOCorrespondenteNoMeio extends DrizzlePreAnaliseRepository {
				override async findDoClienteForUpdate(clienteId: string, tx: Transaction) {
					await db.update(preAnalise).set({ correspondenteId: W }).where(eq(preAnalise.clienteId, clienteId))
					return super.findDoClienteForUpdate(clienteId, tx)
				}
			}

			const troca = await reavaliar(c, new TrocouOCorrespondenteNoMeio())

			expect(troca).toEqual({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(W)
			expect(linha?.encerradaEm).toEqual(ONTEM)
			expect(linha?.reaberturas).toBe(0)
		})

		/**
		 * Review do f2c59c10: entre a leitura (aberta com A, decide encerrar, relógio fixado em HOJE) e a trava, outra
		 * escrita encerrou e uma terceira reabriu com o mesmo A depois de HOJE. O correspondente e o estado são os mesmos
		 * da leitura, mas é outra abertura: a reavaliação não encerra a reabertura (o documento reenviado ficaria sem
		 * pré-análise) nem grava `encerrada_em` antes de `aberta_em`.
		 */
		it('encerrada e reaberta com o mesmo entre a leitura e a trava: não encerra a reabertura', async () => {
			const A = (await criarCorrespondente()).id
			const c = (await criarCliente()).id
			await aguardando(c, { situacao: 'APROVADO', ...revisado })
			await new DrizzlePreAnaliseRepository().save(
				PreAnalise.abrir({ clienteId: c, correspondenteId: A, agora: ONTEM }),
			)
			const depoisDeHoje = new Date(HOJE.getTime() + 60 * 60 * 1000)

			class EncerrouEReabriuNoMeio extends DrizzlePreAnaliseRepository {
				override async findDoClienteForUpdate(clienteId: string, tx: Transaction) {
					// o reenvio que fez a reabertura: o documento novo aguardando
					await aguardando(c)
					await db
						.update(preAnalise)
						.set({ correspondenteId: A, abertaEm: depoisDeHoje, encerradaEm: null, reaberturas: 1 })
						.where(eq(preAnalise.clienteId, clienteId))
					return super.findDoClienteForUpdate(clienteId, tx)
				}
			}

			const troca = await reavaliar(c, new EncerrouEReabriuNoMeio())

			expect(troca).toEqual({ correspondenteAntes: A, correspondenteDepois: A, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.encerradaEm).toBeNull()
			expect(linha?.abertaEm).toEqual(depoisDeHoje)
			expect((await new DrizzlePreAnaliseRepository().findDoCliente(c))?.aberta).toBe(true)
		})

		it('outra transação criou a pré-análise entre a leitura e a gravação: a primeira fica', async () => {
			const X = (await criarCorrespondente()).id
			await criarCorrespondente()
			const c = (await criarCliente()).id
			await aguardando(c)
			await comJornada(c, 'EM_ANALISE')

			class OutraCriouNoMeio extends DrizzlePreAnaliseRepository {
				override async criarSeAusente(pa: PreAnalise, tx: Transaction) {
					await new DrizzlePreAnaliseRepository().save(
						PreAnalise.abrir({ clienteId: pa.clienteId.value, correspondenteId: X, agora: ONTEM }),
					)
					return super.criarSeAusente(pa, tx)
				}
			}

			const troca = await reavaliar(c, new OutraCriouNoMeio())

			expect(troca).toEqual({ correspondenteAntes: X, correspondenteDepois: X, ficouOrfa: false })
			const linha = await gravada(c)
			expect(linha?.correspondenteId).toBe(X)
			expect(linha?.abertaEm).toEqual(ONTEM)
		})
	})
})
