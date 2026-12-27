# Sessão da Steam: Steam Guard uma vez só

## Resposta curta

- **Steam Guard a cada envio: resolvido no app.** A causa era o app, não a Steam.
- **Steam do PC caindo durante o envio: limite da Valve** quando a conta do envio é a mesma que está
  aberta no cliente. O caminho oficial é uma conta só para builds.

## Por que o Steam Guard repetia

O app fazia `+login <usuário> <senha>` em todo envio. A Valve manda usar a senha uma vez e depois só
`+login <usuário>`: "If you do login again and provide your password, a new SteamGuard token will be issued
and required to login." ([Uploading to Steam](https://partner.steamgames.com/doc/sdk/uploading)). A ajuda do
próprio steamcmd diz o mesmo: "For subsequent sessions you can omit the password".

A sessão fica em `builder\config\config.vdf`, dentro da pasta do SDK, e o steamcmd pode regravá-la a cada
login. Ela vale por conta e por pasta de SDK: projetos com a mesma conta e o mesmo SDK dividem a sessão.
Trocar ou reinstalar a pasta do SDK pede uma conexão nova.

## Por que o Steam do PC cai

- Wiki da Valve: "A user can only be logged in once at any time (counting both graphical client as well as
  SteamCMD logins)." ([SteamCMD](https://developer.valvesoftware.com/wiki/SteamCMD))
- Relato igual, resolvido com conta separada:
  [Separate SteamCMD from Steam Client login session](https://steamcommunity.com/discussions/forum/10/6725643788913804437/)

Conta de build recomendada pela Valve: só "Edit App Metadata" e "Publish App Changes To Steam". Para ativar
build de jogo já lançado, a conta precisa de telefone ou do app da Steam, com espera de 3 dias depois de mudar
e-mail ou telefone. O app compara a conta do projeto com a do cliente (`loginusers.vdf`) e avisa quando são a
mesma.

## Como o app entra na Steam

Tudo passa por `SteamSession` (`src-tauri/src/steam_session/`).

| Momento | Linha de comando |
| --- | --- |
| Envio e teste da conexão | `+@ShutdownOnFailedCommand 1 +@NoPromptForPassword 1 +login <usuário> [+run_app_build <vdf>] +quit` |
| Conectar ou renovar | `+login <usuário> <senha> +quit` |

- **Conectar** faz o login com senha e, em seguida, um login só com a sessão salva. Só diz "conectada" se o
  segundo funcionar.
- **Sessão vencida no envio:** com senha no cofre, renova uma única vez (uma aprovação) e continua o envio. Sem
  senha, falha com a ação "Conectar".
- **Falta de rede, excesso de tentativas ou conta em uso** nunca viram login com senha.
- Pedido do Steam Guard sem resposta por 10 minutos encerra o envio, para não travar a fila.
- A senha fica no cofre (DPAPI) e aparece como `********` no log. Ela só vai para a linha de comando do
  steamcmd nos segundos do login.
- `steam-session-changed` avisa a interface; `list_steam_sessions` devolve o estado de cada projeto.

## Na interface

- O estado vem do hook `useSteamSessions` (`steamSessions` em `useWorkspace()`): `statusOf`, `connect`,
  `reuseAccount` e `refresh`. Nenhuma tela lê a sessão de outro lugar.
- `resolveSteamReadiness` (`src/utils/steamReadiness.ts`) diz a primeira coisa que falta para o projeto enviar.
  O chip do card usa essa resposta.
- A tela Steam (`src/components/steam/SteamSurface.tsx`) pede usuário e senha só enquanto a conta não está
  conectada. Se outro projeto já tem uma conta conectada, um botão usa a mesma, sem senha nem Steam Guard.
- O pedido do Steam Guard aparece no card do projeto e na tela Steam (`SteamGuardPrompt`). No celular não há
  campo de código: o steamcmd só espera a aprovação. Quando ele quer um código, o campo aparece.

## Textos do steamcmd que o app reconhece

Extraídos das bibliotecas do steamcmd de 2026-12-15 (imagem `steamcmd/steamcmd`, versão Linux). O tratamento
fica em `login_log.rs`.

| Situação | Texto |
| --- | --- |
| Sessão salva | `Logging in using cached credentials.` |
| Resultado do login | `Logging in user '%s' %s to Steam %s...` seguido de `OK`, `FAILED (%s)` ou `ERROR (%s)` |
| Sem sessão | `Cached credentials not found.`, `FAILED (No cached credentials and @NoPromptForPassword is set)` |
| Sessão inválida | `Cached credential is invalid`, `Warning (invalid cached credentials)` |
| Validade próxima | `Warning: Login token expires at %s` |
| Aprovação no celular | `Please confirm the login in the Steam Mobile app on your phone.`, `Waiting for confirmation...`, `Timed out waiting for confirmation.` |
| Código | `Steam Guard code:`, `Two-factor code:`, `That Steam Guard code was invalid.` |
| Queda no meio | `steamcmd has been disconnected from steam with result %d (%s)` |
| Fim do envio | `Successfully finished AppID %u build (BuildID %d).` |

A Valve não documenta quanto dura a sessão; a comunidade fala em cerca de 200 dias.

O steamcmd novo também aceita `login_with_pat` (token de acesso persistente). Não há documentação pública da
Valve sobre como criar esse token, então o app ainda não usa. Quando houver, ele entra como mais uma variante de
`SteamCredential`.
