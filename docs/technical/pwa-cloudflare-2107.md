# PWA nos fronts Cloudflare Pages (app-community#2107)

## Problema

Os builds do Pages (`app-community-46v.pages.dev`, `app-dev-8jq.pages.dev`, …) não tinham manifest no HTML
inicial. `/manifest.webmanifest` e qualquer arquivo ausente respondiam o `index.html` (modo SPA do Pages,
`text/html`). O app não era instalável nem abria sem conexão.

## O que o build publica (tudo em `public/`, copiado por `expo export`)

| Arquivo | Papel |
| --- | --- |
| `manifest.webmanifest` | Manifest da própria origem: `start_url`/`scope`/`id` = `/`, `standalone`, ícones 192/512 `any` e 512 `maskable` |
| `pwa/*.png` | Ícones do manifest e `apple-touch-icon` (180) |
| `index.html` | `<link rel="manifest">`, `apple-touch-icon`, `theme-color` estáticos |
| `firebase-messaging-sw.js` | Worker único (push). Carrega `pwa-sw.js`; sem ele, continua só com push |
| `pwa-sw.js` | Shell offline, caches e atualização controlada |
| `_headers` | Pages: `no-cache` em documentos, worker e manifest; `immutable` em `/_expo/static/*` e `/assets/*`; `Service-Worker-Allowed: /` |
| `_redirects` | Só aliases (`/manifest.json`, `/apple-touch-icon.png`). Sem `/* /index.html 200`, que também responderia pelos arquivos do PWA |
| `.htaccess` / `web.config` | Mesmo contrato nos vhosts Apache/IIS (MIME `.webmanifest`, `no-cache`) |

O nome e as cores de cada tenant continuam vindo da API (`/pwa/manifest.webmanifest?domain=`). Quando a
API conhece o domínio, `src/web/pwa.js` troca o link pelo manifest do tenant. Em domínio desconhecido
(ex.: `*.pages.dev`), fica o manifest estático.

## Regras do service worker

- Só GET da própria origem. A API fica em outra origem, então resposta autenticada nunca vai para o cache. Pedidos com `Authorization` ou `cache: 'no-store'`, `/health.json` e os próprios scripts do worker vão direto à rede.
- Navegação busca primeiro na rede e guarda o último `index.html`. Sem conexão, abre esse shell. Sem nada salvo, mostra a página "Sem conexão" com "Tentar de novo".
- Bundles com hash: busca primeiro no cache. Manifest, ícones e favicon: responde o cache e atualiza em segundo plano.
- Atualização: o worker novo espera. `window.coPwa.applyUpdate()` (botão "Atualizar" do ui-common) envia `SKIP_WAITING` e recarrega uma vez. O guard de bundle do `index.html` agora só avisa (`co-pwa-update`) e não recarrega sozinho. A primeira instalação, e a troca do worker antigo que só tinha push, ativam na hora.

## Jornada de instalação e avisos (ui-common 1.2.163, ui-common#266)

Banner depois do login, um por vez: nova versão → instalar → avisos. "Agora não" fica gravado para sempre
naquele domínio e modo (`pwa-install-dismissed:<host>:<modo>`, `pwa-push-dismissed:<host>:<modo>`). Para
reativar: **Notificações → App e avisos**. O pedido de permissão do sistema só abre com o toque em
"Ativar avisos". No iPhone, só dentro do app aberto pela Tela de Início.

## Testes

- `npx jest src/tests/web` cobre os arquivos estáticos, os headers, o roteamento e o runtime do worker e o store de atualização.
- `smoke/screens/pwa.smoke.cjs`, contra dev/staging: tipos de arquivo, instalabilidade no Chromium, shell em cache e recarga sem conexão.
