#!/usr/bin/env bash
# "Ignored Build Step" da Vercel (task 39): sai com 0 para pular o build, com 1 para construir.
# Pula só quando nada que o site lê mudou desde o último deploy da branch. Na dúvida, constrói.
set -u

raiz=$(git rev-parse --show-toplevel) || exit 1
cd "$raiz" || exit 1

# SHA do último deploy desta branch. Sem ele (primeiro deploy) ou fora do clone raso, constrói.
anterior="${VERCEL_GIT_PREVIOUS_SHA:-}"
[ -n "$anterior" ] || exit 1
git cat-file -e "${anterior}^{commit}" 2>/dev/null || exit 1

mudados=$(git diff --name-only "$anterior" HEAD) || exit 1
# Redeploy do mesmo commit: alguém pediu de propósito.
[ -n "$mudados" ] || exit 1

# Arquivos da API que o site importa direto (`../../api/src/...`). Pega também os citados em
# comentário, o que só faz construir a mais.
importados=$(grep -rhoE 'api/src/[A-Za-z0-9_./-]+' packages/site/app packages/site/lib packages/site/components 2>/dev/null | sort -u)

while IFS= read -r arquivo; do
	case "$arquivo" in
		packages/api/*)
			for importado in $importados; do
				case "$arquivo" in "packages/${importado}"*) exit 1 ;; esac
			done
			;;
		docs/* | .github/* | .claude/*) ;;
		*) exit 1 ;;
	esac
done <<< "$mudados"

echo "pular-build: nada que o site lê mudou desde ${anterior}"
exit 0
