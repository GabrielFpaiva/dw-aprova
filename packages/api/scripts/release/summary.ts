import type { PendingReport, ReleaseResult } from './release'

const short = (sha: string) => sha.slice(0, 7)
const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|')

function table(pending: PendingReport[]): string {
	if (!pending.length) return 'Nenhuma migration pendente.'
	return [
		'| Migration | Veredito | Motivo |',
		'| --- | --- | --- |',
		...pending.map(
			p =>
				`| \`${p.tag}\` | ${p.verdict === 'auto' ? 'passa sozinha' : 'espera o ok'} | ${cell(p.reasons.join('; ') || '-')} |`,
		),
	].join('\n')
}

export function exitCode(result: ReleaseResult): 0 | 1 {
	// `stale` é um release pulado de propósito, não uma falha.
	return result.status === 'ok' || result.status === 'dry-run' || result.status === 'stale' ? 0 : 1
}

export function summarize(result: ReleaseResult, commit: string): string {
	switch (result.status) {
		case 'ok':
			return [
				'## Release concluído',
				'',
				`Commit \`${short(commit)}\` no ar (deploy \`${result.deployId}\`).`,
				result.migrated.length
					? `Migrations aplicadas: ${result.migrated.map(tag => `\`${tag}\``).join(', ')}.`
					: 'Nenhuma migration pendente.',
			].join('\n')
		case 'dry-run':
			return ['## Ensaio (dry-run): nada foi aplicado', '', table(result.pending)].join('\n')
		case 'stale':
			return [
				'## Release pulado: já existe um commit mais novo na main',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. O release do commit mais novo cuida de tudo.',
			].join('\n')
		case 'held':
			return [
				'## Release parado: há migration que espera o seu ok',
				'',
				table(result.pending),
				'',
				'Para liberar, abra **Actions → Release → Run workflow** e digite em `approve_hold`:',
				'',
				`\`${result.approveWith}\``,
				'',
				'O nome precisa ser o da última migration pendente, para o ok não valer para uma migration que você não viu.',
				'Nada foi aplicado e a API não foi atualizada.',
			].join('\n')
		case 'drift':
			return [
				'## Release parado: banco e repositório divergem',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. Confira `drizzle.__drizzle_migrations` em produção contra o `_journal.json`.',
			].join('\n')
		case 'deploy-failed':
			return [
				'## Deploy falhou',
				'',
				`O Render terminou o deploy como \`${result.deployStatus}\` e manteve a versão anterior no ar. As migrations seguras já aplicadas só adicionam, então a versão anterior continua funcionando.`,
			].join('\n')
		case 'rolled-back':
			return ['## Release falhou e a API voltou à versão anterior', '', result.reason].join('\n')
		case 'rollback-failed':
			return [
				'## Atenção: o release falhou e a volta automática também',
				'',
				result.reason,
				'',
				'Confira o serviço no painel do Render agora.',
			].join('\n')
	}
}

/** Para o caminho em que o release estoura antes de produzir um resultado: o resumo do GitHub nunca fica vazio. */
export function summarizeError(message: string): string {
	return [
		'## Release falhou antes de terminar',
		'',
		message,
		'',
		'Confira o log do job. Se a mensagem fala em migration, olhe `drizzle.__drizzle_migrations` e o painel do Render antes de rodar de novo.',
	].join('\n')
}
