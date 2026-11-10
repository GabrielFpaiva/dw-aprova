/**
 * Os dados do e2e do app (`packages/app/e2e`), num lugar só: o `seed-app.ts` grava e os testes digitam. **Um CPF e
 * um e-mail por teste** (I1 da revisão do plano): a API deixa 3 envios de código por CPF por hora, e um CPF repetido
 * entre testes estoura o limite ou lê o código do teste anterior. Sem import nenhum: o app lê este arquivo.
 */
export const CORRETOR_DO_LINK = { id: '0d3c6a51-8e2b-4f7a-9c14-2b5e8d7a6f30', codigo: 'APPE2E' } as const

/** Clientes já cadastrados (pelo Hub), com e-mail: o código vai direto para o e-mail do cadastro. */
export const CADASTRADOS = {
	direto: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', cpf: '12345678909', email: 'direto@exemplo.com' },
	recarregar: {
		id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
		cpf: '98765432100',
		email: 'recarregar@exemplo.com',
	},
	errado: { id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', cpf: '22233344405', email: 'errado@exemplo.com' },
	sessao: { id: '4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a', cpf: '33322211169', email: 'sessao@exemplo.com' },
	duploToque: { id: '5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b', cpf: '45678912364', email: 'duplo@exemplo.com' },
	recarregarComSessao: {
		id: '7a8b9c0d-1e2f-4a3b-8c5d-6e7f8a9b0c1d',
		cpf: '25814736909',
		email: 'recarregar.sessao@exemplo.com',
	},
	// os do explorar (`explorar.spec.ts`), um por teste
	interesse: {
		id: '8b9c0d1e-2f3a-4b4c-9d6e-7f8a9b0c1d2e',
		cpf: '11122233396',
		email: 'interesse@exemplo.com',
	},
	voltar: { id: '9c0d1e2f-3a4b-4c5d-8e7f-8a9b0c1d2e3f', cpf: '44455566619', email: 'voltar@exemplo.com' },
} as const

/**
 * O imóvel publicado da vitrine do e2e do explorar, com o valor do prédio (task 93: o "A partir de" do 16 vem dele) e
 * sem unidade (a faixa de quartos e metragem fica nula, e a linha some).
 */
export const EMPREENDIMENTO_DO_APP = {
	id: 'ae1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b',
	nome: 'Residencial Jardim Sul',
	bairro: 'Mangabeira',
	valor: '189000.00',
	caracteristicas: ['Varanda', 'Elevador', 'Piscina'],
} as const

/** Cadastrado sem e-mail: "Fale com a DW". */
export const SEM_EMAIL = { id: '6f7a8b9c-0d1e-4f2a-9b4c-5d6e7f8a9b0c', cpf: '74185296355' } as const

/** CPFs que não existem: o cliente nasce na verificação. */
export const NOVOS = {
	email: { cpf: '11144477735', email: 'nova@exemplo.com' },
	link: { cpf: '15935748606', email: 'dolink@exemplo.com' },
} as const

/** Os da Minha compra e do Perfil (`compra.spec.ts`, task 31), um por teste. */
export const COMPRA = {
	interesse: {
		id: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e',
		cpf: '14725836982',
		email: 'compra.interesse@exemplo.com',
	},
	negociacao: {
		id: 'c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f',
		cpf: '96385274128',
		email: 'compra.negociacao@exemplo.com',
	},
	sair: { id: 'd3e4f5a6-b7c8-4d9e-8f1a-2b3c4d5e6f7a', cpf: '32165498791', email: 'compra.sair@exemplo.com' },
	// a 20.1: o envio do documento que falta, com negociação própria (o "Falta 1" de `negociacao` não depende da ordem)
	envio: {
		id: 'e4f5a6b7-c8d9-4e0f-9a1b-3c4d5e6f7a8b',
		cpf: '36925814755',
		email: 'compra.envio@exemplo.com',
	},
} as const

/** Os dados do corretor do link: com eles, a Minha compra mostra o botão de WhatsApp dele. */
export const DADOS_DO_CORRETOR_DO_LINK = {
	creci: '12345-F',
	whatsapp: '83999124477',
	cpf: '85296374100',
} as const

/** A identidade (task 29, frente 4): um CPF e um e-mail por teste, todos novos e pelo link. */
export const IDENTIDADE = {
	aprovada: { cpf: '04302512709', email: 'identidade.aprovada@exemplo.com' },
	recusada: { cpf: '49441597651', email: 'identidade.recusada@exemplo.com' },
	recarregar: { cpf: '82827941805', email: 'identidade.recarregar@exemplo.com' },
} as const

/**
 * O contato logo depois do código (task 119, D5): um CPF e um e-mail por teste. Os clientes novos nascem na verificação;
 * `emAnalise` é cadastrado, com a jornada em análise e **sem nome nem WhatsApp** (o seed o grava assim).
 */
export const CONTATO = {
	novo: { cpf: '73184620590', email: 'contato.novo@exemplo.com' },
	bloqueado: { cpf: '20948516720', email: 'contato.bloqueado@exemplo.com' },
	recarregar: { cpf: '51830294741', email: 'contato.recarregar@exemplo.com' },
	duploToque: { cpf: '64019735875', email: 'contato.duplo@exemplo.com' },
	erro: { cpf: '37290581695', email: 'contato.erro@exemplo.com' },
	sair: { cpf: '90541726307', email: 'contato.sair@exemplo.com' },
	lead: { cpf: '18652073490', email: 'contato.lead@exemplo.com' },
	emAnalise: {
		id: 'f5a6b7c8-d9e0-4f1a-8b2c-4d5e6f7a8b9c',
		cpf: '45709138223',
		email: 'contato.emanalise@exemplo.com',
	},
} as const

/** O lead da página de captura que já tem este WhatsApp: quem digita o mesmo número na 05K não é recusado (D-13). */
export const LEAD_DA_CAPTURA = { nome: 'Pessoa da Captura', telefone: '83977770001' } as const

/** O contato que o seed dá a todo cadastrado do e2e: sem ele, a guarda leva cada entrada à 05K. */
export const CONTATO_DO_SEED = { nome: 'Cliente do E2E', telefone: '83988880000' } as const

/** A pré-aprovação (task 29, frente 4, PR F2): um CPF e um e-mail por teste, todos novos e pelo link. */
export const PRE_APROVACAO = {
	conta: { cpf: '62096654203', email: 'preaprovacao.conta@exemplo.com' },
	devolvido: { cpf: '87072297120', email: 'preaprovacao.devolvido@exemplo.com' },
} as const
