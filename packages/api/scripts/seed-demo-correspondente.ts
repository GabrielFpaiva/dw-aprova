/**
 * Popula um `Financiamento`/`ProcessoCaixa` completo de demonstração para as telas do Hub do
 * correspondente (branch `feat/hub-correspondente`): um empreendimento + unidade, um cliente,
 * o funil de interesse até negociação, o processo Caixa aberto e atribuído ao correspondente
 * de teste, uma simulação, um retorno de exigência, e um `Documento` real em
 * `AGUARDANDO_REVISAO` com arquivo de verdade no Storage (não só a linha no banco).
 *
 * Roda os usecases in-process, com um container tsyringe montado à mão (nada de `TestBed`,
 * que faz `TRUNCATE` — aqui o banco é o remoto compartilhado e os dados são para ficar).
 *
 * Uso, a partir de `packages/api`:
 *   bun --env-file=../../.env scripts/seed-demo-correspondente.ts
 */
import 'reflect-metadata'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { IdentificarCliente } from '@cliente/usecases'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { ConfirmarAnexo, IniciarAnexo } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { CriarEmpreendimento, CriarUnidade } from '@estoque/usecases'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
} from '@financiamento/usecases'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { AvancarInteresse, RegistrarInteresse } from '@interesse/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { IniciarNegociacao } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { pool } from '@shared/db/drizzle/client'
import { negociacao as negociacaoTable } from '@shared/db/drizzle/schema'
import { DespachoDeNotificacoes, definirDespacho } from '@shared/notificacao/despacho'
import { SHARED_REGISTRY } from '@shared/registry'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { registerAll } from '@shared/types/Registry'
import { eq, sql } from 'drizzle-orm'
import { container as rootContainer } from 'tsyringe-neo'

// --- Contas de teste já existentes (ver instruções da task; não recriar) -------------------
const ADMIN_ID = '2f2e5fa6-08e8-461b-aa56-161ab7faa571'
const ADMIN_EMAIL = 'teste.hub@dwaprova.dev'
const CORRESPONDENTE_ID = 'cfad77e8-237f-4611-9b34-d2a456c9ed48'
const CORRESPONDENTE_EMAIL = 'correspondente.teste@dwaprova.dev'
const SENHA = 'SenhaMock#12345'

const ctxAdmin: ExecutionContext = { usuario: { id: ADMIN_ID, email: ADMIN_EMAIL, papel: Papel.ADMIN_GERAL } }
const ctxCorrespondente: ExecutionContext = {
	usuario: { id: CORRESPONDENTE_ID, email: CORRESPONDENTE_EMAIL, papel: Papel.CORRESPONDENTE },
}

// --- CPF com dígito verificador válido (mesmo algoritmo de `shared/objects/CPF.ts`) --------
function digitoVerificador(digitos: number[], pesoInicial: number): number {
	let soma = 0
	for (let i = 0; i < digitos.length; i++) soma += (digitos[i] ?? 0) * (pesoInicial - i)
	const resto = (soma * 10) % 11
	return resto === 10 ? 0 : resto
}
function gerarCpfValido(): string {
	// Nove dígitos aleatórios, não todos iguais (a regra rejeita CPF repetido, ex. 111.111.111-11).
	let base: number[]
	do {
		base = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
	} while (base.every(d => d === base[0]))
	const d1 = digitoVerificador(base, 10)
	const d2 = digitoVerificador([...base, d1], 11)
	return [...base, d1, d2].join('')
}

// --- Container manual (repositórios Drizzle reais, storage real, e-mail mockado) -----------
// `integration` usa Drizzle real e `SupabaseDocumentoStorage` real nos três domínios que
// importam; o único ponto onde diverge de `real` é o `EmailProvider` (Mock em vez de Resend) —
// exatamente o que este script quer: grava de verdade, não dispara e-mail de verdade.
const container = rootContainer.createChildContainer()
for (const registry of [
	SHARED_REGISTRY,
	CLIENTE_REGISTRY,
	DOCUMENTO_REGISTRY,
	EQUIPE_REGISTRY,
	ESTOQUE_REGISTRY,
	FINANCIAMENTO_REGISTRY,
	INTERESSE_REGISTRY,
	NEGOCIACAO_REGISTRY,
]) {
	registerAll(container, registry.integration)
}
definirDespacho(() => container.resolve(DespachoDeNotificacoes))

async function main() {
	// 1. Empreendimento + unidade disponível.
	const criarEmpreendimento = container.resolve(CriarEmpreendimento)
	const { id: empreendimentoId } = await criarEmpreendimento.execute(
		{
			nome: 'Residencial Demo Correspondente',
			endereco: {
				logradouro: 'Rua Deputado José Sinval',
				numero: '450',
				bairro: 'Bancários',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58051-900',
			},
			descricao: 'Empreendimento de demonstração para o Hub do correspondente.',
			caracteristicas: ['Piscina', 'Portaria 24h'],
			galeria: [],
		},
		ctxAdmin,
	)
	console.log(`empreendimento criado: ${empreendimentoId}`)

	const criarUnidade = container.resolve(CriarUnidade)
	const { unidade } = await criarUnidade.execute(
		{
			empreendimentoId,
			bloco: 'D',
			numero: `${Math.floor(100 + Math.random() * 800)}`,
			andar: 3,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '280000.00',
		},
		ctxAdmin,
	)
	console.log(`unidade criada: ${unidade.id} (${unidade.bloco}/${unidade.numero})`)

	// 2. Cliente por CPF.
	const identificarCliente = container.resolve(IdentificarCliente)
	const cpf = gerarCpfValido()
	const { clienteId } = await identificarCliente.execute({ cpf }, {})
	console.log(`cliente identificado: ${clienteId} (cpf ${cpf})`)

	// 3. Interesse.
	const registrarInteresse = container.resolve(RegistrarInteresse)
	const { id: interesseId } = await registrarInteresse.execute({ unidadeId: unidade.id }, { clienteId })
	console.log(`interesse registrado: ${interesseId}`)

	// 4. Avança RECEBIDO -> CONTATO_REALIZADO -> VISITA_AGENDADA -> UNIDADE_ESCOLHIDA.
	const avancarInteresse = container.resolve(AvancarInteresse)
	for (let i = 0; i < 3; i++) {
		const { estado } = await avancarInteresse.execute({ id: interesseId }, ctxAdmin)
		console.log(`interesse avançado: ${estado}`)
	}

	// 5. Garante que o correspondente de teste está disponível para o rodízio.
	await db.execute(sql`update usuario set disponivel = true where id = ${CORRESPONDENTE_ID}`)

	// 6. Inicia a negociação — dispara `EscolherCorrespondente` internamente.
	const iniciarNegociacao = container.resolve(IniciarNegociacao)
	const negociacaoResult = await iniciarNegociacao.execute({ interesseId }, ctxAdmin)
	const negociacaoId = negociacaoResult.id
	console.log(
		`negociação iniciada: ${negociacaoId} (correspondente escolhido: ${negociacaoResult.correspondenteId})`,
	)

	if (negociacaoResult.correspondenteId !== CORRESPONDENTE_ID) {
		console.warn(
			`correspondente escolhido (${negociacaoResult.correspondenteId}) difere do de teste — corrigindo direto no banco.`,
		)
		await db
			.update(negociacaoTable)
			.set({ correspondenteId: CORRESPONDENTE_ID })
			.where(eq(negociacaoTable.id, negociacaoId))
	}

	// 7. Abre o processo Caixa.
	const abrirProcesso = container.resolve(AbrirProcessoCaixa)
	const { id: processoCaixaId } = await abrirProcesso.execute({ negociacaoId }, ctxAdmin)
	console.log(`processo Caixa aberto: ${processoCaixaId}`)

	// 8. Simulação.
	const registrarSimulacao = container.resolve(RegistrarSimulacao)
	await registrarSimulacao.execute(
		{
			id: processoCaixaId,
			valorUnidade: '280000.00',
			rendaConsiderada: '3500.00',
			entrada: '28000.00',
			subsidio: '0.00',
			fgts: '0.00',
			valorFinanciado: '230000.00',
			prazoMeses: 360,
			parcelaEstimada: '1580.00',
		},
		ctxCorrespondente,
	)
	console.log('simulação registrada')

	// 9a. Envio à Caixa e avanço para EM_ANALISE — só de lá dá para registrar uma EXIGENCIA
	// (registrarRetorno leva para PENDENCIA, e PENDENCIA só é alcançável a partir de EM_ANALISE).
	const registrarEnvio = container.resolve(RegistrarEnvioACaixa)
	await registrarEnvio.execute(
		{ id: processoCaixaId, protocolo: `DEMO-${Date.now()}`, enviadoEm: new Date() },
		ctxCorrespondente,
	)
	console.log('envio à Caixa registrado (DOCUMENTACAO_ENVIADA)')

	const avancarEtapaBancaria = container.resolve(AvancarEtapaBancaria)
	await avancarEtapaBancaria.execute({ id: processoCaixaId }, ctxCorrespondente)
	console.log('etapa avançada para EM_ANALISE')

	// 9b. Retorno da Caixa (exigência), para a C02 mostrar histórico.
	const registrarRetorno = container.resolve(RegistrarRetorno)
	await registrarRetorno.execute(
		{
			id: processoCaixaId,
			tipo: 'EXIGENCIA',
			descricao: 'Falta comprovante de renda atualizado',
			recebidoEm: new Date(),
		},
		ctxCorrespondente,
	)
	console.log('retorno (EXIGENCIA) registrado')

	// 10. Inicia o anexo de um documento real.
	const pdfMinimo = pdfMinimoValido()
	const iniciarAnexo = container.resolve(IniciarAnexo)
	const { documentoId, uploadUrl } = await iniciarAnexo.execute(
		{
			negociacaoId,
			tipo: 'RG_CPF',
			nomeArquivo: 'rg-cpf.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: pdfMinimo.byteLength,
		},
		ctxAdmin,
	)
	console.log(`anexo iniciado: documento ${documentoId}`)

	// 11. Upload real do arquivo para a URL assinada.
	const upload = await fetch(uploadUrl, {
		method: 'PUT',
		headers: { 'content-type': 'application/pdf' },
		body: pdfMinimo,
	})
	if (!upload.ok) {
		throw new Error(`upload falhou: ${upload.status} ${await upload.text().catch(() => '')}`)
	}
	console.log('upload concluído')

	// 12. Confirma o anexo — verifica de verdade no Storage.
	const confirmarAnexo = container.resolve(ConfirmarAnexo)
	const { situacao } = await confirmarAnexo.execute({ id: documentoId }, ctxAdmin)
	console.log(`anexo confirmado: situação ${situacao}`)

	// --- Verificação direta no banco ----------------------------------------------------------
	const verificacao = await db.execute(sql`
		select
			n.id as negociacao_id, n.correspondente_id,
			p.id as processo_caixa_id, p.etapa,
			(select count(*) from simulacao where processo_id = p.id) as simulacoes,
			(select count(*) from retorno_caixa where processo_id = p.id) as retornos,
			d.id as documento_id, d.situacao as documento_situacao
		from negociacao n
		join processo_caixa p on p.negociacao_id = n.id
		join documento d on d.negociacao_id = n.id
		where n.id = ${negociacaoId}
	`)
	console.log('verificação no banco:', verificacao.rows[0])

	console.log('\n=== IDs para as rotas do Hub ===')
	console.log(`processo_caixa: ${processoCaixaId}  ->  /dwhub/financiamentos/${processoCaixaId}`)
	console.log(`documento:      ${documentoId}  ->  /dwhub/documentos/${documentoId}`)

	// --- Verificação via API HTTP real (best-effort) ----------------------------------------
	await verificarViaHttp(processoCaixaId, documentoId)
}

/** PDF válido mínimo (cabeçalho + trailer), pequeno o bastante para não pesar no upload de teste. */
function pdfMinimoValido(): Uint8Array {
	const conteudo = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>
endobj
xref
0 4
0000000000 65535 f
trailer
<< /Size 4 /Root 1 0 R >>
startxref
0
%%EOF`
	return new TextEncoder().encode(conteudo)
}

async function verificarViaHttp(processoCaixaId: string, documentoId: string): Promise<void> {
	const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = process.env
	if (!NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
		console.warn('sem NEXT_PUBLIC_SUPABASE_URL/ANON_KEY no ambiente — pulando verificação HTTP')
		return
	}
	try {
		const login = await fetch(
			`${NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`,
			{
				method: 'POST',
				headers: { apikey: NEXT_PUBLIC_SUPABASE_ANON_KEY, 'content-type': 'application/json' },
				body: JSON.stringify({ email: CORRESPONDENTE_EMAIL, password: SENHA }),
			},
		)
		const sessao = (await login.json().catch(() => ({}))) as { access_token?: string; error?: string }
		if (!sessao.access_token) {
			console.warn('login do correspondente falhou — pulando verificação HTTP:', sessao)
			return
		}
		const auth = { authorization: `Bearer ${sessao.access_token}` }
		const base = process.env.API_BASE_URL ?? 'http://localhost:3333'

		const processoResp = await fetch(`${base}/hub/correspondente/processos/${processoCaixaId}`, {
			headers: auth,
		})
		console.log(`GET /hub/correspondente/processos/${processoCaixaId} -> ${processoResp.status}`)
		console.log(await processoResp.text().catch(() => '<sem corpo>'))

		const documentoResp = await fetch(`${base}/hub/correspondente/documentos/${documentoId}`, {
			headers: auth,
		})
		console.log(`GET /hub/correspondente/documentos/${documentoId} -> ${documentoResp.status}`)
		console.log(await documentoResp.text().catch(() => '<sem corpo>'))
	} catch (erro) {
		console.warn('verificação HTTP não pôde ser feita (API provavelmente não está rodando em :3333):', erro)
	}
}

main()
	.catch(erro => {
		console.error('falha no seed:', erro)
		process.exitCode = 1
	})
	.finally(async () => {
		definirDespacho(null)
		await pool.end()
	})
