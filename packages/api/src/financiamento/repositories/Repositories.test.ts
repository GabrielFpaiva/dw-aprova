import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, CORRETOR_ID, PAGINA_INTEIRA } from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	aprovarCredito,
	correspondente,
	pdfDoProcesso,
	prepararFinanciamento,
	valores,
} from '@test/support/financiamento'
import { sql } from 'drizzle-orm'
import { chaveDoFormulario, chaveDoPrintDaAnalise, ProcessoCaixa, RetornoCaixa, Simulacao } from '../entities'
import { Banco, EtapaProcesso as E, ResultadoAnaliseCredito as R, TipoRetorno } from '../enums'
import { ProcessoCaixaRepository, RetornoCaixaRepository, SimulacaoRepository } from './index'

for (const mode of ['mock', 'integration'] as const)
	describe(`financiamento · contrato dos repositórios · ${mode}`, () => {
		let env: Awaited<ReturnType<typeof prepararFinanciamento>>,
			ps: ProcessoCaixaRepository,
			ss: SimulacaoRepository,
			rs: RetornoCaixaRepository,
			p: ProcessoCaixa
		beforeEach(async () => {
			env = await prepararFinanciamento(mode)
			ps = env.bed.resolve(ProcessoCaixaRepository)
			ss = env.bed.resolve(SimulacaoRepository)
			rs = env.bed.resolve(RetornoCaixaRepository)
			p = ProcessoCaixa.criar({ negociacaoId: env.n.id.value, abertoPor: correspondente.usuario.id })
			await ps.salvar(p)
		})
		afterEach(async () => env.bed.destroy())
		/** A fila do corretor só olha processo parado em `PENDENCIA`; leva `p` até lá. */
		const emPendencia = async () => {
			aprovarCredito(p)
			for (const etapa of [
				E.SIMULACAO,
				E.AGUARDANDO_ASSINATURA,
				E.DOCUMENTACAO_ENVIADA,
				E.EM_ANALISE,
				E.INCONFORME,
			])
				p.avancar(etapa)
			await ps.salvar(p)
		}
		const retorno = (tipo = TipoRetorno.INCONFORMIDADE, recebidoEm = new Date()) =>
			RetornoCaixa.criar({
				processoId: p.id.value,
				tipo,
				abrePendencia: tipo === TipoRetorno.INCONFORMIDADE,
				descricao: 'Resposta Caixa',
				recebidoEm,
				registradoPor: correspondente.usuario.id,
			})
		it('restaura, isola mutações, atualiza e filtra a fila', async () => {
			const lido = await ps.findById(p.id.value)
			aprovarCredito(lido!)
			lido!.avancar(E.SIMULACAO)
			expect((await ps.findById(p.id.value))?.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
			await ps.salvar(lido!)
			expect((await ps.findVivoDaNegociacao(env.n.id.value))?.etapa).toBe(E.SIMULACAO)
			expect((await ps.findAtivoDoCliente(CLIENTE_ID))?.id.value).toBe(p.id.value)
			expect(await ps.findById(crypto.randomUUID())).toBeNull()
			expect(await ps.listar({ etapa: E.EM_ANALISE }, PAGINA_INTEIRA)).toHaveLength(0)
			expect(await ps.listar({ correspondenteId: correspondente.usuario.id }, PAGINA_INTEIRA)).toHaveLength(1)
			expect(await ps.listar({}, { limite: 1, offset: 1 })).toHaveLength(0)
		})
		/** Task 65: o resultado da análise de crédito volta do banco como foi gravado. */
		it('a análise de crédito ida e volta: aprovado, e o condicionado encerrado com a condição', async () => {
			aprovarCredito(p)
			await ps.salvar(p)
			const lido = await ps.findById(p.id.value)
			expect(lido?.etapa).toBe(E.ANALISE_CREDITO)
			expect(lido?.credito).toMatchObject({
				resultado: R.APROVADO_30,
				condicao: null,
				por: correspondente.usuario.id,
			})
			expect(lido?.credito?.em.getTime()).toBe(p.credito?.em.getTime())

			// Um segundo processo da mesma negociação: o vivo e o encerrado convivem.
			const condicionado = ProcessoCaixa.restore({
				...p.toProps(),
				id: crypto.randomUUID(),
				etapa: E.DOCUMENTOS_RECEBIDOS,
				credito: null,
			})
			condicionado.registrarAnaliseDeCredito(
				R.CONDICIONADO,
				'Entrada mínima de R$ 20 mil',
				correspondente.usuario.id,
			)
			await ps.salvar(condicionado)
			const encerrado = await ps.findById(condicionado.id.value)
			expect(encerrado?.etapa).toBe(E.CREDITO_NAO_APROVADO)
			expect(encerrado?.estaVivo).toBe(false)
			expect(encerrado?.credito).toMatchObject({
				resultado: R.CONDICIONADO,
				condicao: 'Entrada mínima de R$ 20 mil',
			})
		})
		/** Task 96: a descrição e o print da análise voltam do banco como foram gravados. */
		it('a análise com descrição e print ida e volta', async () => {
			const print = {
				chave: chaveDoPrintDaAnalise(p.id.value, crypto.randomUUID(), 'image/png'),
				contentType: 'image/png',
			}
			p.registrarAnaliseDeCredito(R.APROVADO_25, null, correspondente.usuario.id, {
				descricao: 'Print do sistema do banco',
				print,
			})
			await ps.salvar(p)
			expect((await ps.findById(p.id.value))?.credito).toMatchObject({
				resultado: R.APROVADO_25,
				descricao: 'Print do sistema do banco',
				print,
			})
		})
		if (mode === 'integration')
			/** O banco cobra o mesmo que a entidade para os anexos da análise (task 96). */
			it('os CHECKs dos anexos: só com a análise, chave e tipo juntos, descrição aparada, print do processo', async () => {
				const tentar = (set: ReturnType<typeof sql>) =>
					erroDe(db.execute(sql`update processo_caixa set ${set} where id = ${p.id.value}`))
				const por = correspondente.usuario.id
				const aprovado = sql`etapa = 'ANALISE_CREDITO', credito_resultado = 'APROVADO_30', credito_em = now(), credito_por = ${por}`
				const chave = `analise/${p.id.value}/${crypto.randomUUID()}.png`
				for (const set of [
					sql`credito_descricao = 'sem análise'`,
					sql`credito_print_chave = ${chave}, credito_print_tipo = 'image/png'`,
					sql`${aprovado}, credito_print_chave = ${chave}`,
					sql`${aprovado}, credito_print_tipo = 'image/png'`,
					sql`${aprovado}, credito_descricao = ' x '`,
					sql`${aprovado}, credito_descricao = ''`,
					sql`${aprovado}, credito_descricao = ${'x'.repeat(1001)}`,
					sql`${aprovado}, credito_print_chave = ${`analise/${crypto.randomUUID()}/${crypto.randomUUID()}.png`}, credito_print_tipo = 'image/png'`,
				])
					expect((await tentar(set)).message).toContain('Failed query')
				await db.execute(
					sql`update processo_caixa set ${aprovado}, credito_descricao = 'ok', credito_print_chave = ${chave}, credito_print_tipo = 'image/png' where id = ${p.id.value}`,
				)
				expect((await ps.findById(p.id.value))?.credito?.print?.chave).toBe(chave)
			})
		if (mode === 'integration')
			/** O banco cobra o mesmo que `creditoCabeNaEtapa`, para quem escrever por fora da entidade. */
			it('os CHECKs do crédito: etapa e resultado andam juntos, e a condição só no condicionado', async () => {
				const tentar = (set: ReturnType<typeof sql>) =>
					erroDe(db.execute(sql`update processo_caixa set ${set} where id = ${p.id.value}`))
				const por = correspondente.usuario.id
				for (const set of [
					sql`etapa = 'ANALISE_CREDITO'`,
					sql`credito_resultado = 'APROVADO_30', credito_em = now(), credito_por = ${por}`,
					sql`etapa = 'ANALISE_CREDITO', credito_resultado = 'RECUSADO', credito_em = now(), credito_por = ${por}`,
					sql`etapa = 'ANALISE_CREDITO', credito_resultado = 'APROVADO_30', credito_em = now()`,
					sql`etapa = 'ANALISE_CREDITO', credito_resultado = 'APROVADO_30', credito_em = now(), credito_por = ${por}, credito_condicao = 'sobra'`,
					sql`etapa = 'CREDITO_NAO_APROVADO', encerrado_em = now(), credito_resultado = 'CONDICIONADO', credito_em = now(), credito_por = ${por}`,
					sql`etapa = 'CREDITO_NAO_APROVADO', encerrado_em = now(), credito_resultado = 'CONDICIONADO', credito_em = now(), credito_por = ${por}, credito_condicao = ' x '`,
					sql`etapa = 'CREDITO_NAO_APROVADO', encerrado_em = now(), credito_resultado = 'APROVADO_25', credito_em = now(), credito_por = ${por}`,
					sql`etapa = 'CREDITO_NAO_APROVADO', credito_resultado = 'RECUSADO', credito_em = now(), credito_por = ${por}`,
				])
					expect((await tentar(set)).message).toContain('Failed query')
				await db.execute(
					sql`update processo_caixa set etapa = 'CREDITO_NAO_APROVADO', encerrado_em = now(), credito_resultado = 'CONDICIONADO', credito_em = now(), credito_por = ${por}, credito_condicao = 'Entrada de R$ 20 mil' where id = ${p.id.value}`,
				)
				expect((await ps.findById(p.id.value))?.etapa).toBe(E.CREDITO_NAO_APROVADO)
			})
		it('a redistribuição da negociação muda a fila sem alterar o processo', async () => {
			env.n.atribuirCorrespondente(CORRETOR_ID)
			await env.ns.save(env.n)
			expect(await ps.listar({ correspondenteId: correspondente.usuario.id }, PAGINA_INTEIRA)).toHaveLength(0)
			expect(await ps.listar({ correspondenteId: CORRETOR_ID }, PAGINA_INTEIRA)).toHaveLength(1)
		})
		it('unicidade do vivo e protocolo, encerramento e nova tentativa', async () => {
			const novo = ProcessoCaixa.criar({ negociacaoId: env.n.id.value, abertoPor: correspondente.usuario.id })
			expect((await erroDe(ps.salvar(novo))).message).toContain('PROCESSO_JA_ABERTO')
			aprovarCredito(p)
			p.registrarSimulacao()
			p.registrarAceite(correspondente.usuario.id)
			p.liberarFormulario(chaveDoFormulario(p.id.value, crypto.randomUUID()), correspondente.usuario.id)
			p.registrarAssinadoRecebido(correspondente.usuario.id)
			p.registrarEnvio('protocolo-unico', new Date(), Banco.CAIXA)
			p.avancar(E.EM_ANALISE)
			p.avancar(E.CONFORME)
			await ps.salvar(p)
			expect(await ps.findVivoDaNegociacao(env.n.id.value)).toBeNull()
			expect((await ps.findAtivoDoCliente(CLIENTE_ID))?.etapa).toBe(E.CONFORME)
			await ps.salvar(novo)
			aprovarCredito(novo)
			novo.registrarSimulacao()
			novo.registrarAceite(correspondente.usuario.id)
			novo.liberarFormulario(chaveDoFormulario(novo.id.value, crypto.randomUUID()), correspondente.usuario.id)
			novo.registrarAssinadoRecebido(correspondente.usuario.id)
			novo.registrarEnvio('protocolo-unico', new Date(), Banco.CAIXA)
			expect((await erroDe(ps.salvar(novo))).message).toContain('PROTOCOLO_JA_USADO')
			expect(await ps.listar({}, PAGINA_INTEIRA)).toHaveLength(1)
			expect(await ps.listar({ etapa: E.CONFORME }, PAGINA_INTEIRA)).toHaveLength(1)
			expect((await ps.findAtivoDoCliente(CLIENTE_ID))?.id.value).toBe(novo.id.value)
		})
		it('não mostra processo de negociação cancelada ao app', async () => {
			env.n.cancelar('cancelada', 30)
			await env.ns.save(env.n)
			expect(await ps.findAtivoDoCliente(CLIENTE_ID)).toBeNull()
		})
		it('simulações são anexadas e a vigente independe da ordem de inserção', async () => {
			expect(await ss.vigenteDoProcesso(p.id.value)).toBeNull()
			const base = Simulacao.criar({
				...valores,
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			}).toProps()
			const antiga = Simulacao.restore({ ...base, registradaEm: new Date('2026-09-01') })
			const nova = Simulacao.restore({
				...base,
				id: crypto.randomUUID(),
				pdf: pdfDoProcesso(p.id.value),
				registradaEm: new Date('2026-09-02'),
				entrada: '25000.00',
			})
			await ss.anexar(nova)
			await ss.anexar(antiga)
			expect((await ss.vigenteDoProcesso(p.id.value))?.toProps().entrada).toBe('25000.00')
			expect((await ss.listarDoProcesso(p.id.value)).map(s => s.id.value)).toEqual([
				nova.id.value,
				antiga.id.value,
			])
			expect(await erroDe(ss.anexar(antiga))).toBeInstanceOf(Error)
			expect(await ss.listarDoProcesso(crypto.randomUUID())).toHaveLength(0)
		})
		it('a simulação volta inteira: perguntas e o PDF', async () => {
			const s = Simulacao.criar({
				...valores,
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			})
			await ss.anexar(s)
			expect((await ss.findById(s.id.value))?.toProps()).toEqual(s.toProps())
			expect(await ss.findById(crypto.randomUUID())).toBeNull()
		})
		it('perguntas parciais voltam iguais', async () => {
			const parcial = Simulacao.criar({
				...valores,
				perguntas: { ...Simulacao.SEM_PERGUNTAS, servidorPublico: true },
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			})
			await ss.anexar(parcial)
			expect((await ss.findById(parcial.id.value))?.toProps().perguntas).toEqual({
				...Simulacao.SEM_PERGUNTAS,
				servidorPublico: true,
			})
		})
		it('a antiga, sem nada do PDF, volta com os campos novos nulos', async () => {
			const antiga = Simulacao.restore({
				...Simulacao.criar({
					...valores,
					processoId: p.id.value,
					registradaPor: correspondente.usuario.id,
					pdf: pdfDoProcesso(p.id.value),
				}).toProps(),
				...Simulacao.SEM_CAMPOS_DO_PDF,
			})
			await ss.anexar(antiga)
			expect((await ss.findById(antiga.id.value))?.toProps()).toEqual(antiga.toProps())
		})
		it('um arquivo, uma simulação: a segunda com a mesma chave é PDF_JA_USADO', async () => {
			const pdf = pdfDoProcesso(p.id.value)
			const nova = () =>
				Simulacao.criar({ ...valores, processoId: p.id.value, registradaPor: correspondente.usuario.id, pdf })
			await ss.anexar(nova())
			expect((await erroDe(ss.anexar(nova()))).message).toContain('PDF_JA_USADO')
			expect(await ss.listarDoProcesso(p.id.value)).toHaveLength(1)
		})
		it('no mesmo instante, a vigente é a de maior id (decisão 12)', async () => {
			const em = new Date('2026-09-20T12:00:00Z')
			const base = Simulacao.criar({
				...valores,
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			}).toProps()
			const [menor, maior] = [
				'00000000-0000-4000-8000-000000000001',
				'ffffffff-ffff-4fff-bfff-ffffffffffff',
			].map(id => Simulacao.restore({ ...base, id, registradaEm: em, pdf: pdfDoProcesso(p.id.value) }))
			await ss.anexar(maior!)
			await ss.anexar(menor!)
			expect((await ss.vigenteDoProcesso(p.id.value))?.id.value).toBe(maior!.id.value)
		})
		it('retornos em ordem, pendências por corretor, resolução sem mudar o histórico', async () => {
			await emPendencia()
			const a = retorno(TipoRetorno.INCONFORMIDADE, new Date('2026-09-01'))
			const b = retorno(TipoRetorno.CONFORMIDADE, new Date('2026-09-02'))
			await rs.anexar(b)
			await rs.anexar(a)
			expect((await rs.listarDoProcesso(p.id.value)).map(r => r.id.value)).toEqual([a.id.value, b.id.value])
			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(1)
			expect(
				await rs.listarExigenciasAbertasDoCorretor(correspondente.usuario.id, PAGINA_INTEIRA),
			).toHaveLength(0)
			expect(await rs.listarExigenciasAbertasDoCorretor(undefined, PAGINA_INTEIRA)).toHaveLength(1)
			a.resolver(CORRETOR_ID)
			await rs.marcarResolvido(a)
			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(0)
			expect((await rs.listarDoProcesso(p.id.value))[0]?.toProps()).toEqual(a.toProps())
			expect((await erroDe(rs.marcarResolvido(a))).message).toContain('PENDENCIA_JA_RESOLVIDA')
			expect((await erroDe(rs.marcarResolvido(b))).message).toContain('RETORNO_NAO_ADMITE_RESOLUCAO')
			expect(await erroDe(rs.anexar(b))).toBeInstanceOf(Error)
		})
		/**
		 * `PENDENCIA → CONFORME` é transição legítima: a Caixa dá conformidade por cima da
		 * inconformidade em vez de esperar a resposta. A inconformidade continua
		 * aberta no histórico, que é a verdade, mas deixa de ser trabalho — e sem este filtro
		 * ficaria para sempre na fila do corretor, com cara de tarefa que dá para fazer.
		 *
		 * Vale também para a negociação encerrada: cancelada, ninguém vai atrás de exigência
		 * de um financiamento que não vai acontecer.
		 */
		it('exigência aberta some da fila quando o processo sai de PENDENCIA', async () => {
			await emPendencia()
			await rs.anexar(retorno())
			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(1)

			p.avancar(E.CONFORME)
			await ps.salvar(p)

			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(0)
			expect(await rs.listarExigenciasAbertasDoCorretor(undefined, PAGINA_INTEIRA)).toHaveLength(0)
		})

		it('exigência aberta some da fila quando a negociação é cancelada', async () => {
			await emPendencia()
			await rs.anexar(retorno())
			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(1)

			env.n.cancelar('cliente desistiu', 30)
			await env.ns.save(env.n)

			expect(await rs.listarExigenciasAbertasDoCorretor(CORRETOR_ID, PAGINA_INTEIRA)).toHaveLength(0)
		})
	})
