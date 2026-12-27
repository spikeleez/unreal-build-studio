# Sessão da Steam: Steam Guard uma vez só

Estado em 2026-12-27: pesquisa concluída, nenhum código escrito ainda. Trabalho pausado.

## Resposta curta

- **Steam Guard a cada envio: dá para resolver.** A causa está no app, não na Steam.
- **Steam do PC caindo durante o envio: é limite da Valve** quando a conta do envio é a mesma que está
  aberta no cliente. O caminho oficial é uma conta só para builds.

## Causa 1: o app faz login com senha em todo envio

`run_steampipe_upload` (`src-tauri/src/steam.rs`) monta `+login <usuário> <senha>` sempre que há senha no
cofre. O login de teste (`SteamLoginTest`) passa pelo mesmo código.

- A documentação da Valve manda logar com senha uma vez e depois usar só `+login <usuário>`. Sobre repetir a
  senha: "If you do login again and provide your password, a new SteamGuard token will be issued and required
  to login." ([Uploading to Steam](https://partner.steamgames.com/doc/sdk/uploading))
- A ajuda do próprio steamcmd diz o mesmo: "For subsequent sessions you can omit the password".
- A sessão fica em `builder\config\config.vdf`, dentro da pasta do SDK, e pode ser regravada a cada login. O
  app só lê esse arquivo (`discovery::inspect_steam_sdk`), nunca o substitui. Trocar a pasta do SDK perde a
  sessão.

## Causa 2: a mesma conta no cliente e no steamcmd

- Wiki da Valve: "A user can only be logged in once at any time (counting both graphical client as well as
  SteamCMD logins)." ([SteamCMD](https://developer.valvesoftware.com/wiki/SteamCMD))
- Relato igual no fórum: o cliente cai ao usar o steamcmd, e o envio falha se a pessoa volta ao cliente antes
  do fim. Com conta separada não cai.
  ([tópico](https://steamcommunity.com/discussions/forum/10/6725643788913804437/))
- Mecanismo provável: as duas sessões usam o mesmo LoginID e a primeira cai com `LogonSessionReplaced`
  ([SteamKit #217](https://github.com/SteamRE/SteamKit/pull/217)). Não achei opção do steamcmd para mudar isso.
- A Valve recomenda conta dedicada com "Edit App Metadata" e "Publish App Changes To Steam". Para ativar build
  de jogo já lançado, a conta precisa de telefone ou do app móvel, com espera de 3 dias após mudar e-mail ou
  telefone.
- Não confirmado: se a conta de build do Cauã é a mesma do cliente dele. Só dá para ver no PC dele.

## Mensagens reais do steamcmd

Extraídas de `steamconsole.so` (imagem `steamcmd/steamcmd` do Docker Hub, biblioteca de 2026-12-15, versão
Linux). Não foram vistas em um login real.

| Situação | Texto |
| --- | --- |
| Sessão salva | `Logging in using cached credentials.` |
| Login com senha | `Logging in using username/password.` |
| Login em curso | `Logging in user '%s' %s to Steam %s...` seguido de `OK` ou `FAILED (%s)` |
| Sem sessão | `Cached credentials not found.` |
| Sem sessão e sem prompt | `FAILED (No cached credentials and @NoPromptForPassword is set)` |
| Sessão inválida | `Cached credential is invalid`, `Warning (invalid cached credentials)` |
| Sessão que não renova | `If using cached credentials, this may indicate your client cannot renew its token.` |
| Validade | `Warning: Login token expires at %s` |
| Código por e-mail | `Steam Guard code:`, `That Steam Guard code was invalid.` |
| Código do app | `Enter the current code from your Steam Guard Mobile Authenticator app`, `Two-factor code:` |
| Pedido de senha | `password: ` |
| Queda no meio | `steamcmd has been disconnected from steam with result %d (%s)` |
| Motivos em `%s` | `Invalid Password`, `Rate Limit Exceeded`, `Expired`, `License expired`, `Session Replaced`, `Logged In Elsewhere`, `Two-factor code mismatch` |
| Fim do envio | `Successfully finished AppID %u build (BuildID %d).` |

`Please confirm the login in the Steam Mobile app on your phone.` (já tratada em `steam.rs`) não aparece nessa
biblioteca; não procurei em outras.

O steamcmd novo também tem `login_with_pat env <variável>` (token de acesso persistente, com aviso de
validade). Não achei documentação da Valve sobre onde criar esse token. Vale rever antes de implementar.

Duração da sessão: a Valve não documenta. Há relato da comunidade de cerca de 200 dias.

## Desenho planejado

1. Módulo puro `steam_session.rs`, com testes: leitura do `config.vdf`, `steam_id_for(sdk, username) ->
   Option<String>` e classificação das falhas de login (sessão inválida, senha errada, limite de tentativas,
   sem conexão, conta em uso em outro lugar).
2. Envio sempre com `+@NoPromptForPassword 1 +login <usuário>`, sem senha na linha de comando. Assinatura de
   `run_steampipe_upload` mantida.
3. Senha usada só para conectar, em um processo curto (`+login <usuário> <senha> +quit`), dentro do modo
   `SteamLoginTest`: testa a sessão salva primeiro e só pede login se ela for inválida. Falha de rede ou limite
   de tentativas nunca dispara login com senha.
4. Sessão vencida no envio: com senha no cofre, uma única reconexão e o envio continua; sem senha, erro com uma
   ação só, reconectar.
5. Senha trocada por `********` em qualquer linha de log.
6. Preflight avisa antes da build quando falta sessão para aquela conta (hoje aceita sessão de qualquer conta).
7. Aviso quando a conta do envio é a mesma do cliente aberto (`HKCU\Software\Valve\Steam`, `AutoLoginUser`).
8. UI conforme `docs/UI-HUB.md` (branch `claude/project-thread-43hnif`): `ProjectSteamChip`, `SteamSurface` e
   `SteamGuardInline` em `src/components/steam/`.

## Combinado com as outras frentes

- Builds e sequências: usa `steam_session::steam_id_for`; cria `steam_live.rs` e `SteamDefaultPublishField.tsx`,
  que entra na superfície da Steam ao lado da branch padrão. Envios que dividem a pasta do SDK ficam em série.
- Integração: branch `integration/hub-only`. Espera as linhas de comando e saídas acima para o steamcmd falso do
  CI, os passos de teste no PC do Cauã e as notas de versão em português.

## Próximo passo

Trazer `integration/hub-only` para esta branch e começar pelo item 1.
