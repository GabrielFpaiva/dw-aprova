/**
 * Popula um `Financiamento`/`ProcessoCaixa` completo de demonstração para as telas do Hub do
 * correspondente: um empreendimento + unidade, um cliente na carteira de um corretor de demo, o
 * funil de interesse até negociação, `RG_CPF` e `COMPROVANTE_RESIDENCIA` anexados de verdade
 * (arquivo no Storage, não só a linha no banco), a sinalização "documentação anexada" — que
 * atribui o correspondente e abre o processo Caixa —, uma simulação e um retorno de exigência.
 *
 * **Por que a demo tem um corretor próprio.** Desde a fase 1D a negociação nasce sem
 * correspondente, e quem o atribui, junto com o processo, é a sinalização do corretor
 * (`SinalizarDocumentacaoAnexada`, só `CORRETOR`, e só na própria carteira). Para percorrer o
 * fluxo real sem fingir papel nem corrigir `correspondente_id` direto no banco, o cliente e o
 * interesse ficam na carteira de uma conta de corretor fixa, criada aqui como o
 * `seed-usuario-teste.ts` cria: conta no Auth com `app_metadata.papel` e perfil em `usuario`
 * com o mesmo id.
 *
 * **Idempotente.** Rodar de novo não duplica nada: o corretor tem id e e-mail fixos, o cliente
 * tem CPF fixo, e cada passo procura o que já existe (empreendimento pelo nome, unidade pela
 * localização, negociação ativa do cliente, documento vivo do tipo, processo vivo da negociação,
 * etapa do processo) antes de criar. Uma execução que caiu no meio continua de onde parou.
 *
 * Roda os usecases in-process, com um container tsyringe montado à mão (nada de `TestBed`,
 * que faz `TRUNCATE` — aqui o banco é o remoto compartilhado e os dados são para ficar).
 *
 * **Só age como o correspondente de teste.** A sinalização escolhe por menor carga, com sorteio no
 * empate. Antes de sinalizar, o script lê os candidatos e a carga pelas mesmas portas de
 * `EscolherCorrespondente` e aborta se o correspondente de teste não for o único com a menor carga.
 * Depois de sinalizar, confere quem ficou com a negociação e para ali se não for ele. O script
 * nunca conduz o processo de outro correspondente.
 *
 * Pré-requisito: a migration `0033_processo_atribuido` (valor `PROCESSO_ATRIBUIDO` do enum
 * `tipo_notificacao`) aplicada no banco. Sem ela, o aviso que a sinalização grava falha.
 *
 * Uso, a partir de `packages/api`:
 *   bun --env-file=../../.env scripts/seed-demo-correspondente.ts
 */
import 'reflect-metadata'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { CadastrarCliente } from '@cliente/usecases'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
import { SinalizarDocumentacaoAnexada } from '@conducao/usecases'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { ConfirmarAnexo, IniciarAnexo } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { CriarEmpreendimento, CriarUnidade, PublicarEmpreendimento } from '@estoque/usecases'
import { INSTANCE_REGISTRY as FINANCEIRO_REGISTRY } from '@financeiro/registry'
import { EtapaProcesso, ResultadoAnaliseCredito, TipoRetorno } from '@financiamento/enums'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import {
	AvancarEtapaBancaria,
	IniciarPdfDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
} from '@financiamento/usecases'
import { INSTANCE_REGISTRY as FOLLOWUP_REGISTRY } from '@followup/registry'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { AvancarInteresse, RegistrarInteresse } from '@interesse/usecases'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { IniciarNegociacao } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { pool } from '@shared/db/drizzle/client'
import { DespachoDeNotificacoes, definirDespacho } from '@shared/notificacao/despacho'
import { SHARED_REGISTRY } from '@shared/registry'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { registerAll } from '@shared/types/Registry'
import { sql } from 'drizzle-orm'
import { type InjectionToken, container as rootContainer } from 'tsyringe-neo'

// --- Contas de teste já existentes (ver instruções da task; não recriar) -------------------
// O admin só cadastra o estoque, que é trabalho de administrador de imóveis; nada do fluxo
// do cliente passa por ele.
const ADMIN_ID = '2f2e5fa6-08e8-461b-aa56-161ab7faa571'
const ADMIN_EMAIL = 'teste.hub@dwaprova.dev'
const CORRESPONDENTE_TESTE_ID = 'cfad77e8-237f-4611-9b34-d2a456c9ed48'
const CORRESPONDENTE_TESTE_EMAIL = 'correspondente.teste@dwaprova.dev'
const SENHA = 'SenhaMock#12345'

// --- Conta de demo criada (ou reaproveitada) por este script --------------------------------
const CORRETOR_ID = '7c3e9d2a-5b1f-4e8a-9c6d-0d3e4a5b6c7d'
const CORRETOR_EMAIL = 'corretor.demo@dwaprova.dev'

// --- Dados fixos da demo: são eles que fazem a segunda execução achar a primeira -----------
const NOME_EMPREENDIMENTO = 'Residencial Demo Correspondente'
/** Bloco `E`: as execuções antigas, não idempotentes, criavam unidades no bloco `D` com número sorteado. */
const BLOCO = 'E'
const NUMERO = '101'

const ctxGerente: ExecutionContext = { usuario: { id: ADMIN_ID, email: ADMIN_EMAIL, papel: Papel.GERENTE } }
const ctxCorretor: ExecutionContext = {
	usuario: { id: CORRETOR_ID, email: CORRETOR_EMAIL, papel: Papel.CORRETOR },
}

// --- CPF com dígito verificador válido (mesmo algoritmo de `shared/objects/CPF.ts`) --------
function digitoVerificador(digitos: number[], pesoInicial: number): number {
	let soma = 0
	for (let i = 0; i < digitos.length; i++) soma += (digitos[i] ?? 0) * (pesoInicial - i)
	const resto = (soma * 10) % 11
	return resto === 10 ? 0 : resto
}
/** Base fixa, não sorteada: o CPF é a chave pela qual a segunda execução acha o cliente. */
function cpfComDigitos(base: string): string {
	const digitos = [...base].map(Number)
	const d1 = digitoVerificador(digitos, 10)
	const d2 = digitoVerificador([...digitos, d1], 11)
	return [...digitos, d1, d2].join('')
}
const CPF_DEMO = cpfComDigitos('471902583')

// --- Container manual (repositórios Drizzle reais, storage real, e-mail mockado) -----------
// `integration` usa Drizzle real e `SupabaseDocumentoStorage` real nos domínios que importam; o
// único ponto onde diverge de `real` é o `EmailProvider` (Mock em vez de Resend) e o bureau de
// crédito (Mock, cenário `LIBERA` por padrão) — exatamente o que este script quer: grava de
// verdade, não dispara e-mail nem consulta paga.
const container = rootContainer.createChildContainer()
for (const registry of [
	SHARED_REGISTRY,
	CLIENTE_REGISTRY,
	CONDUCAO_REGISTRY,
	CREDITO_REGISTRY,
	DOCUMENTO_REGISTRY,
	EQUIPE_REGISTRY,
	ESTOQUE_REGISTRY,
	// O `RegistrarRetorno` pede o `FinanceiroRepository` (task 68): abre o financeiro na conformidade.
	FINANCEIRO_REGISTRY,
	FINANCIAMENTO_REGISTRY,
	FOLLOWUP_REGISTRY,
	INTERESSE_REGISTRY,
	JORNADA_REGISTRY,
	LEAD_REGISTRY,
	NEGOCIACAO_REGISTRY,
]) {
	registerAll(container, registry.integration)
}
definirDespacho(() => container.resolve(DespachoDeNotificacoes))

/** Repositório é token abstrato, que o `InjectionToken` do tsyringe não aceita: o mesmo cast dos testes. */
function repositorio<T>(token: abstract new (...args: never[]) => T): T {
	return container.resolve(token as unknown as InjectionToken<T>)
}

async function main() {
	// 0. Corretor de demo (Auth + `usuario`), reaproveitado se já existir.
	await garantirCorretorDemo()

	// 1. Empreendimento + unidade disponível.
	const unidadeId = await garantirUnidade()

	// 2. Cliente na carteira do corretor de demo — o cadastro do Hub, feito pelo próprio corretor.
	const clienteId = await garantirCliente()

	// 3–5. Interesse, funil e negociação — pulados se o cliente já tem negociação ativa.
	const negociacoes = repositorio(NegociacaoRepository)
	const ativa = await negociacoes.findAtivaDoCliente(clienteId)
	let negociacaoId: string
	if (ativa) {
		negociacaoId = ativa.id.value
		console.log(`negociação ativa reaproveitada: ${negociacaoId} (etapa ${ativa.etapa})`)
	} else {
		const interesseId = await garantirInteresse(clienteId, unidadeId)

		// Avança até UNIDADE_ESCOLHIDA, de onde estiver: RECEBIDO -> CONTATO_REALIZADO -> VISITA_AGENDADA -> UNIDADE_ESCOLHIDA.
		const avancarInteresse = container.resolve(AvancarInteresse)
		const interesses = repositorio(InteresseRepository)
		let estado = (await interesses.findById(interesseId))?.estado
		while (estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			;({ estado } = await avancarInteresse.execute({ id: interesseId }, ctxCorretor))
			console.log(`interesse avançado: ${estado}`)
		}

		// A negociação nasce sem correspondente; quem o atribui é a sinalização, mais abaixo.
		const iniciarNegociacao = container.resolve(IniciarNegociacao)
		;({ id: negociacaoId } = await iniciarNegociacao.execute({ interesseId }, ctxCorretor))
		console.log(`negociação iniciada: ${negociacaoId}`)
	}

	// 6. A documentação obrigatória da sinalização, anexada pelo corretor como o Hub faz.
	const documentoId = await garantirAnexo(negociacaoId, clienteId, TipoDocumento.RG_CPF, 'rg-cpf.pdf')
	await garantirAnexo(
		negociacaoId,
		clienteId,
		TipoDocumento.COMPROVANTE_RESIDENCIA,
		'comprovante-residencia.pdf',
	)

	// 7. Garante que o correspondente de teste está disponível para o rodízio.
	await db.execute(sql`update usuario set disponivel = true where id = ${CORRESPONDENTE_TESTE_ID}`)

	// 8. Sinaliza "documentação anexada": escolhe o correspondente e abre o processo Caixa.
	const processos = repositorio(ProcessoCaixaRepository)
	const vivo = await processos.findVivoDaNegociacao(negociacaoId)
	let processoCaixaId: string
	if (vivo) {
		processoCaixaId = vivo.id.value
		const atribuido = (await negociacoes.findById(negociacaoId))?.correspondenteId?.value
		exigirCorrespondenteDeTeste(atribuido, `o processo ${processoCaixaId}, já aberto,`)
		console.log(`processo Caixa reaproveitado: ${processoCaixaId}`)
	} else {
		await exigirQueASinalizacaoEscolhaOCorrespondenteDeTeste(negociacaoId)
		const sinalizar = container.resolve(SinalizarDocumentacaoAnexada)
		const saida = await sinalizar.execute({ id: negociacaoId }, ctxCorretor)
		processoCaixaId = saida.processoId
		console.log(
			`documentação sinalizada: processo ${processoCaixaId}, correspondente ${saida.correspondenteId}`,
		)
		// Cinto e suspensório: a leitura de cima não trava nada, e a carga pode ter mudado até a escolha.
		exigirCorrespondenteDeTeste(saida.correspondenteId, `a sinalização (processo ${processoCaixaId})`)
	}

	const ctxCorrespondente: ExecutionContext = {
		usuario: { id: CORRESPONDENTE_TESTE_ID, email: CORRESPONDENTE_TESTE_EMAIL, papel: Papel.CORRESPONDENTE },
	}

	// 9. O trabalho do correspondente, a partir da etapa em que o processo estiver: simulação,
	// envio à Caixa, EM_ANALISE e o retorno de exigência (registrarRetorno leva para PENDENCIA,
	// e PENDENCIA só é alcançável a partir de EM_ANALISE). Parado em PENDENCIA, nada a fazer.
	await conduzirAtePendencia(processoCaixaId, ctxCorrespondente)

	// --- Verificação direta no banco ----------------------------------------------------------
	const verificacao = await db.execute(sql`
		select
			n.id as negociacao_id, n.correspondente_id,
			p.id as processo_caixa_id, p.etapa,
			(select count(*) from simulacao where processo_id = p.id) as simulacoes,
			(select count(*) from retorno_caixa where processo_id = p.id) as retornos,
			d.id as documento_id, d.tipo as documento_tipo, d.situacao as documento_situacao
		from negociacao n
		join processo_caixa p on p.negociacao_id = n.id
		join documento d on d.negociacao_id = n.id
		where n.id = ${negociacaoId} and p.id = ${processoCaixaId}
	`)
	console.log('verificação no banco:', verificacao.rows)

	console.log('\n=== IDs para as rotas do Hub ===')
	console.log(`processo_caixa: ${processoCaixaId}  ->  /dwhub/financiamentos/${processoCaixaId}`)
	console.log(`documento:      ${documentoId}  ->  /dwhub/documentos/${documentoId}`)

	// --- Verificação via API HTTP real (best-effort) ----------------------------------------
	await verificarViaHttp(processoCaixaId, documentoId)
}

/**
 * O script só conduz o processo como o correspondente de teste. Qualquer outro recebeu o processo
 * de verdade, e agir por ele seria trabalhar a fila de outra pessoa.
 */
function exigirCorrespondenteDeTeste(correspondenteId: string | undefined, onde: string): void {
	if (correspondenteId === CORRESPONDENTE_TESTE_ID) return
	throw new Error(
		`${onde} ficou com o correspondente ${correspondenteId ?? '(nenhum)'}, não com o de teste ` +
			`(${CORRESPONDENTE_TESTE_ID}). O script para aqui e não conduz o processo de outro correspondente.`,
	)
}

/**
 * Antes de sinalizar, prevê a escolha. A negociação que já tem correspondente ativo e disponível
 * fica com ele; sem um, ou com um que saiu, `EscolherCorrespondente` sorteia entre os de menor
 * carga. Lê os candidatos e a carga pelas mesmas portas que ele (`findCorrespondentesDisponiveis`
 * e `contarAbertosPorCorrespondente`) e aborta, antes de qualquer escrita, se o correspondente de
 * teste não for o único com a menor carga.
 */
async function exigirQueASinalizacaoEscolhaOCorrespondenteDeTeste(negociacaoId: string): Promise<void> {
	const candidatos = (await repositorio(UsuarioRepository).findCorrespondentesDisponiveis()).map(
		pessoa => pessoa.id.value,
	)
	const atual = (await repositorio(NegociacaoRepository).findById(negociacaoId))?.correspondenteId?.value
	if (atual && candidatos.includes(atual)) {
		exigirCorrespondenteDeTeste(atual, `a negociação ${negociacaoId}`)
		return
	}

	if (!candidatos.includes(CORRESPONDENTE_TESTE_ID)) {
		throw new Error(
			`o correspondente de teste (${CORRESPONDENTE_TESTE_ID}) não está entre os disponíveis — abortado antes de sinalizar`,
		)
	}
	const carga = await repositorio(ProcessosDoCorrespondente).contarAbertosPorCorrespondente(candidatos)
	const doTeste = carga.get(CORRESPONDENTE_TESTE_ID) ?? 0
	const empatadosOuMenores = candidatos.filter(
		id => id !== CORRESPONDENTE_TESTE_ID && (carga.get(id) ?? 0) <= doTeste,
	)
	if (empatadosOuMenores.length > 0) {
		const lista = empatadosOuMenores.map(id => `${id} (${carga.get(id) ?? 0})`).join(', ')
		throw new Error(
			`o correspondente de teste tem carga ${doTeste} e não é o único com a menor: ${lista}. ` +
				'A sinalização poderia escolher outro — abortado antes de sinalizar.',
		)
	}
}

/**
 * Conta no Auth com `app_metadata.papel` e perfil em `usuario` com o mesmo id — o mesmo que o
 * `seed-usuario-teste.ts` faz, com o id fixo para a segunda execução reaproveitar a conta.
 */
async function garantirCorretorDemo(): Promise<void> {
	const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
	if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
		throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (rode com --env-file=../../.env)')
	}
	const usuarios = `${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/admin/users`
	const headers = {
		apikey: SUPABASE_SERVICE_ROLE_KEY,
		authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
		'content-type': 'application/json',
	}

	const existente = await fetch(`${usuarios}/${CORRETOR_ID}`, { headers })
	if (existente.ok) {
		const conta = (await existente.json()) as { email?: string }
		if (conta.email !== CORRETOR_EMAIL) {
			throw new Error(`a conta ${CORRETOR_ID} existe no Auth com outro e-mail: ${conta.email}`)
		}
		console.log(`corretor de demo reaproveitado: ${CORRETOR_EMAIL}`)
	} else if (existente.status === 404) {
		const resposta = await fetch(usuarios, {
			method: 'POST',
			headers,
			body: JSON.stringify({
				id: CORRETOR_ID,
				email: CORRETOR_EMAIL,
				password: SENHA,
				email_confirm: true,
				app_metadata: { papel: Papel.CORRETOR },
			}),
		})
		if (!resposta.ok) {
			throw new Error(
				`Falha no Auth ao criar o corretor de demo: ${resposta.status} ${await resposta.text()}`,
			)
		}
		console.log(`corretor de demo criado: ${CORRETOR_EMAIL}`)
	} else {
		throw new Error(
			`Falha no Auth ao procurar o corretor de demo: ${existente.status} ${await existente.text()}`,
		)
	}

	await db.execute(sql`
		insert into usuario (id, nome, email, papel) values (${CORRETOR_ID}, 'Corretor Demo', ${CORRETOR_EMAIL}, ${Papel.CORRETOR})
		on conflict (id) do update set papel = excluded.papel, ativo = true
	`)
}

/** Procura a unidade demo em todo empreendimento com o nome da demo; cria o que faltar. */
async function garantirUnidade(): Promise<string> {
	const empreendimentos = (await repositorio(EmpreendimentoRepository).list()).filter(
		e => e.nome === NOME_EMPREENDIMENTO,
	)
	const unidades = repositorio(UnidadeRepository)
	for (const empreendimento of empreendimentos) {
		const achada = (await unidades.list({ empreendimentoId: empreendimento.id.value })).find(
			u => u.bloco === BLOCO && u.numero === NUMERO,
		)
		if (achada) {
			console.log(`unidade reaproveitada: ${achada.id.value} (${BLOCO}/${NUMERO}, ${achada.estado})`)
			return achada.id.value
		}
	}

	let empreendimentoId = empreendimentos[0]?.id.value
	if (empreendimentoId) {
		console.log(`empreendimento reaproveitado: ${empreendimentoId}`)
	} else {
		const criarEmpreendimento = container.resolve(CriarEmpreendimento)
		;({ id: empreendimentoId } = await criarEmpreendimento.execute(
			{
				nome: NOME_EMPREENDIMENTO,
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
			ctxGerente,
		))
		console.log(`empreendimento criado: ${empreendimentoId}`)
	}
	// O interesse e a negociação só entram em empreendimento publicado (decisões da supertask de 29/09, item 3).
	await container
		.resolve(PublicarEmpreendimento)
		.execute({ id: empreendimentoId, publicado: true }, ctxGerente)

	const criarUnidade = container.resolve(CriarUnidade)
	const { unidade } = await criarUnidade.execute(
		{
			empreendimentoId,
			bloco: BLOCO,
			numero: NUMERO,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '280000.00',
		},
		ctxGerente,
	)
	console.log(`unidade criada: ${unidade.id} (${unidade.bloco}/${unidade.numero})`)
	return unidade.id
}

async function garantirCliente(): Promise<string> {
	const existente = await repositorio(ClienteRepository).findByCpf(CPF_DEMO)
	if (existente) {
		if (existente.corretorId?.value !== CORRETOR_ID) {
			throw new Error(`o cliente demo (cpf ${CPF_DEMO}) está na carteira de outro corretor`)
		}
		console.log(`cliente reaproveitado: ${existente.id.value} (cpf ${CPF_DEMO})`)
		return existente.id.value
	}

	const cadastrarCliente = container.resolve(CadastrarCliente)
	const { clienteId } = await cadastrarCliente.execute(
		{
			nome: 'Cliente Demo Correspondente',
			cpf: CPF_DEMO,
			telefone: '(83) 99876-5432',
			email: 'cliente.demo@dwaprova.dev',
			// obrigatório desde a task 84: sem ele o `CadastrarCliente` recusa na entrada
			primeiroImovel: true,
		},
		ctxCorretor,
	)
	console.log(`cliente cadastrado: ${clienteId} (cpf ${CPF_DEMO})`)
	return clienteId
}

async function garantirInteresse(clienteId: string, unidadeId: string): Promise<string> {
	const vivo = (await repositorio(InteresseRepository).findVivosDoCliente(clienteId)).find(
		i => i.unidadeId.value === unidadeId,
	)
	if (vivo) {
		console.log(`interesse reaproveitado: ${vivo.id.value} (${vivo.estado})`)
		return vivo.id.value
	}
	// O "Tenho interesse" do app: o interesse copia o corretor da carteira do cliente.
	const registrarInteresse = container.resolve(RegistrarInteresse)
	const { id } = await registrarInteresse.execute({ unidadeId }, { clienteId })
	console.log(`interesse registrado: ${id}`)
	return id
}

/**
 * `IniciarAnexo` → upload real para a URL assinada → `ConfirmarAnexo`, como o Hub. Documento
 * vivo que já chegou é reaproveitado; um preso em `ENVIANDO` é retomado pelo mesmo pedido.
 */
async function garantirAnexo(
	negociacaoId: string,
	clienteId: string,
	tipo: TipoDocumento,
	nomeArquivo: string,
): Promise<string> {
	const vivo = await repositorio(DocumentoRepository).findVivoDoTipo(clienteId, tipo, negociacaoId)
	if (vivo && vivo.situacao !== SituacaoDocumento.ENVIANDO) {
		console.log(`${tipo} reaproveitado: documento ${vivo.id.value} (${vivo.situacao})`)
		return vivo.id.value
	}

	const pdfMinimo = pdfMinimoValido()
	const iniciarAnexo = container.resolve(IniciarAnexo)
	const { documentoId, uploadUrl } = await iniciarAnexo.execute(
		{
			negociacaoId,
			tipo,
			nomeArquivo,
			contentType: 'application/pdf',
			tamanhoBytes: pdfMinimo.byteLength,
		},
		ctxCorretor,
	)
	console.log(`anexo de ${tipo} iniciado: documento ${documentoId}`)

	const upload = await fetch(uploadUrl, {
		method: 'PUT',
		headers: { 'content-type': 'application/pdf' },
		body: pdfMinimo,
	})
	if (!upload.ok) {
		const motivo = `${upload.status} ${await upload.text().catch(() => '')}`
		// Retomada: a URL não sobrescreve objeto já enviado, e o arquivo pode ter subido na execução anterior.
		if (!vivo) throw new Error(`upload de ${tipo} falhou: ${motivo}`)
		console.warn(`upload de ${tipo} recusado na retomada (${motivo}) — confirmando o que já subiu`)
	} else {
		console.log(`upload de ${tipo} concluído`)
	}

	// Confirma o anexo — verifica de verdade no Storage.
	const confirmarAnexo = container.resolve(ConfirmarAnexo)
	const { situacao } = await confirmarAnexo.execute({ id: documentoId }, ctxCorretor)
	console.log(`anexo de ${tipo} confirmado: situação ${situacao}`)
	return documentoId
}

async function conduzirAtePendencia(processoCaixaId: string, ctx: ExecutionContext): Promise<void> {
	const processos = repositorio(ProcessoCaixaRepository)
	for (;;) {
		const etapa = (await processos.findById(processoCaixaId))?.etapa
		switch (etapa) {
			case EtapaProcesso.DOCUMENTOS_RECEBIDOS:
				// Desde a task 65 a simulação espera a análise de crédito aprovada.
				await container
					.resolve(RegistrarAnaliseDeCredito)
					.execute({ id: processoCaixaId, resultado: ResultadoAnaliseCredito.APROVADO_30 }, ctx)
				console.log('análise de crédito registrada (ANALISE_CREDITO)')
				break
			case EtapaProcesso.ANALISE_CREDITO: {
				// Desde 24/09 a simulação nasce com o PDF do simulador: sobe um PDF de demo pela URL assinada.
				const pdf = pdfMinimoValido()
				const { chave, url } = await container
					.resolve(IniciarPdfDaSimulacao)
					.execute({ id: processoCaixaId, contentType: 'application/pdf', tamanhoBytes: pdf.byteLength }, ctx)
				const envio = await fetch(url, {
					method: 'PUT',
					headers: { 'content-type': 'application/pdf' },
					body: pdf,
				})
				if (!envio.ok) throw new Error(`upload do PDF da simulação falhou: ${envio.status}`)
				await container.resolve(RegistrarSimulacao).execute(
					{
						id: processoCaixaId,
						pdf: chave,
						valorAvaliacao: '285000.00',
						valorUnidade: '280000.00',
						valorFinanciado: '230000.00',
						entrada: '28000.00',
						subsidio: '0.00',
						cotaMaximaPct: '80.00',
						comprometimentoRendaPct: '29.87',
						prazoMeses: 360,
						prazoMaximoMeses: 420,
						carenciaMeses: null,
						sistemaAmortizacao: 'PRICE / TR',
						seguradora: 'CAIXA SEGURADORA',
						tipoPagamento: 'Débito em conta',
						parcelaEstimada: '1580.00',
						jurosNominais: 'TR + 4.5000% a.a.',
						jurosEfetivos: 'TR + 4.5941% a.a.',
						descontoJurosPct: null,
						tipoPessoa: 'Física',
						tipoFinanciamento: 'Aquisição de imóvel novo',
						cidade: 'JOAO PESSOA - PB',
						itemProduto: 'NPMCMV - Imóvel Novo Individual',
						rendaConsiderada: '3500.00',
						prazoConstrucaoMeses: null,
						dataSimulacao: new Date().toISOString().slice(0, 10),
						perguntas: {
							fgtsTresAnos: true,
							subsidioAnterior: false,
							relacionamentoCaixa: true,
							servidorPublico: false,
							creditoSalarioOuPrevidencia: false,
							maisDeUmComprador: false,
							loteAlienado: false,
						},
					},
					ctx,
				)
				console.log('simulação registrada')
				break
			}
			case EtapaProcesso.SIMULACAO:
				// Já estava para trás antes da task 65: o envio sai de AGUARDANDO_ASSINATURA, depois do aceite
				// do cliente (`RegistrarAceiteDaSimulacao`, do corretor), e este passo falha com
				// TRANSICAO_DE_PROCESSO_INVALIDA. Fica anotado na spec da task 65.
				await container
					.resolve(RegistrarEnvioACaixa)
					.execute(
						{ id: processoCaixaId, protocolo: `DEMO-${Date.now()}`, enviadoEm: new Date(), banco: 'CAIXA' },
						ctx,
					)
				console.log('envio à Caixa registrado (DOCUMENTACAO_ENVIADA)')
				break
			case EtapaProcesso.DOCUMENTACAO_ENVIADA:
				await container.resolve(AvancarEtapaBancaria).execute({ id: processoCaixaId }, ctx)
				console.log('etapa avançada para EM_ANALISE')
				break
			case EtapaProcesso.EM_ANALISE:
				// Retorno da Caixa (exigência: inconformidade que abre pendência), para a C02 mostrar histórico.
				await container.resolve(RegistrarRetorno).execute(
					{
						id: processoCaixaId,
						tipo: TipoRetorno.INCONFORMIDADE,
						abrePendencia: true,
						descricao: 'Falta comprovante de renda atualizado',
						recebidoEm: new Date(),
					},
					ctx,
				)
				console.log('retorno (INCONFORMIDADE com pendência) registrado')
				break
			default:
				console.log(`processo em ${etapa}: nada mais a conduzir`)
				return
		}
	}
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
				body: JSON.stringify({ email: CORRESPONDENTE_TESTE_EMAIL, password: SENHA }),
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
