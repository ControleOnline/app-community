# Build dos fronts no Cloudflare Pages = build do GitHub (app-community#2142)

## Problema

Desde a #2177 (23/12), os fronts web são publicados pelos projetos Cloudflare Pages
(`app-dev`, `app-staging`, `app-manager`, `app-shop`, `app-admin`, `app-mkt` e `app-community`),
com build no push. O comando de build de cada projeto foi escrito à mão no painel
(`cp env.local.sample` + `sed`) e não seguia o build do GitHub (`.github/actions/web-export-deploy`).
Resultado, conferido no bundle publicado em `staging.controleonline.com` em 27/12:

- socket `wss://s.controleonline.com`, quando o GitHub usa `wss://wss.s.controleonline.com` (o dev também saía errado: `wss://d.` em vez de `wss://wss.d.`);
- ZOOM 80 em dev/staging, quando o GitHub usa 100;
- `API_PLAYWRIGHT` de staging também nos fronts de produção;
- nenhuma das validações (API de dev, contrato de módulos e de empresa);
- `health.json` com `commit: "unknown"` e domínio sem `https://`.

## Solução

Um só script de build, versionado no repositório e usado pelos dois lados:

| Arquivo | Papel |
| --- | --- |
| `scripts/web-build/write-env-local.cjs` | Gera `config/env.local.js`. Usado pela action do GitHub e pelo build do Pages |
| `scripts/web-build/web-target.cjs` | API, socket, zoom e layout por ambiente (`dev`/`staging`/`master`), iguais ao job `1 · Configure` |
| `scripts/web-build/cloudflare-pages-build.cjs` | Comando de build dos projetos Pages: mesmos passos e mesma ordem da action |
| `scripts/web-build/cloudflare-pages-projects.json` | Manifesto dos projetos: branch, `CO_WEB_ENV`, `CO_APP_DOMAIN` e variáveis |
| `scripts/web-build/cloudflare-pages-config.cjs` | Gera o corpo do PATCH da API do Cloudflare para um projeto |

`src/tests/workflows/cloudflarePagesBuild.test.js` roda o job `configure` real do `deploy.yml` e compara.
Também exige que os comandos de instalação, validação e build da action apareçam sem mudança no build do Pages.
Mudou o `deploy.yml` ou a action e o Pages ficou para trás: o teste falha na PR.

## Comparação item a item

| Item do build GitHub | No Cloudflare Pages | Observação |
| --- | --- | --- |
| Node 20 (`setup-node`) | `NODE_VERSION=20` | Variável do projeto |
| `Validate development API target` | Sim | Mesmo `validate-dev-api-target.cjs` |
| `Creating Config` (API, socket, domínio, MANAGER_APP, ZOOM, VAPID, NEW_RELIC) | Sim | Mesmo writer, saída idêntica |
| `Update Submodules` | **Fora** | O repositório não tem submódulos (sem `.gitmodules`). O passo não faz nada no GitHub |
| `Install frozen package versions` (`npm install --legacy-peer-deps --ignore-scripts --no-package-lock`) | Sim | `SKIP_DEPENDENCY_INSTALL=1` desliga a instalação padrão do Pages, para usar as mesmas flags |
| `Validate installed module and company contracts` (`APP_ENV=production`) | Sim | |
| `Build the reviewed package composition` (`manager:prepare` + `expo export`) | Sim | `EXPO_PUBLIC_MANAGER_LAYOUT`: master = `MANAGER_LAYOUT` ou `legacy`; dev/staging = `modern`, como o job web |
| `Write health.json` | Sim | Commit vem de `CF_PAGES_COMMIT_SHA`; domínio com `https://`, como no GitHub |
| `Guard remote_dir` e `Deploy FTP` | **Fora** | Só valem para FTP. No Pages, a publicação é o próprio upload de `dist` |
| `vars.MANAGER_LAYOUT` (`modern`) | `MANAGER_LAYOUT=modern` nos projetos de master | Atualize os dois juntos |
| `vars.APP_API_ENTRYPOINT`, `vars.APP_SOCKET` (master) | Aceitas com o mesmo nome | Não definidas no GitHub hoje, então ficam de fora dos projetos |
| `vars.FIREBASE_WEB_VAPID_KEY` | Aceita com o mesmo nome | Não definida no GitHub (repo e org), então fica de fora. Vazia = chave padrão do FCM nos dois |
| Secrets `NEW_RELIC_*` (org) | **Fora** | O `env.local.js` lê esses valores em tempo de execução (`process.env`). O bundle web do Expo só embute `EXPO_PUBLIC_*`, então eles chegam vazios ao navegador também no GitHub. O New Relic do web é configurado por empresa (Integrações). Só o Android usa os secrets |
| `APP_TYPE` | **Não escrito** | Igual ao GitHub: vem de `people_domain.app_type` em tempo de execução. Os comandos antigos do Pages gravavam um valor fixo |
| Secrets de FTP, Android, Play e smoke | **Fora** | Não pertencem ao build web |
| — | Renomeia `dist/assets/node_modules` → `assets/nm` | Só no Pages: o upload ignora pastas `node_modules`. Sem isso, as fontes de ícones somem (#1687) |

## Como aplicar a um projeto

O token do Cloudflare só funciona a partir do `gateway-oracle`, que não tem node:

```bash
node scripts/web-build/cloudflare-pages-config.cjs app-staging | ssh gateway-oracle \
  'curl -s -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
   --data @- https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/pages/projects/app-staging'
```

Aplique só depois que a branch daquele projeto tiver `scripts/web-build`:

- `app-dev` quando chegar em `dev`;
- `app-staging` quando a RC chegar em `staging`;
- os projetos de `master` quando a RC chegar em `master`.

Antes disso, o comando novo não acha o script e o build quebra. Depois de aplicar, dispare um novo
deploy do projeto e confira `/health.json` (commit preenchido) e o bloco `env` do bundle.
