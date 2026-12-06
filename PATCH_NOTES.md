## [v2.0.0] — Fila e Agendamentos, Webhooks, Hooks de Pipeline e Verificação Pré-voo

### Novidades

- **Fila de builds**: coloque vários perfis e ações em sequência, reordene, pause, retome e escolha se a fila deve parar quando uma build falhar. A fila é salva e volta pausada ao reabrir o app.
- **Agendamentos**: builds em horário fixo (com dias da semana), em intervalos de minutos ou **automaticamente a cada novo commit** na branch alvo. A origem de cada build (`Manual`, `Fila`, `Agendado`, `Novo commit`) aparece no histórico.
- **Notificações por webhook**: envie início, sucesso, falha e cancelamento para **Discord**, **Slack** ou **JSON genérico**, com versão, build, branch@commit, duração e Steam BuildID. As URLs ficam no cofre local e nunca são exportadas.
- **Verificação pré-voo**: antes de rodar, o app confere projeto, engine, espaço em disco, estado do Git, SDK e credenciais Steam, App ID, Depots e hooks. Os resultados aparecem na tela de Revisão, e a execução é bloqueada quando há erros.
- **Hooks de pipeline**: rode seus próprios comandos antes e depois do Git, da build Unreal, do ZIP e do upload Steam, além de ao concluir ou falhar. Os hooks recebem as variáveis `UBS_*` (versão, build, branch, commit, pasta de saída, BuildID Steam e outras).
- **Variáveis de ambiente por perfil**, repassadas ao UAT, ao `steamcmd` e aos hooks.
- **Git mais completo**: atualização de submódulos, `git lfs pull` e **tag automática** (ex.: `v1.2.0-b45`, com push opcional) quando a pipeline termina com sucesso.
- **Resumo de erros e avisos** nos detalhes de cada build, com as linhas do log agrupadas e contadas.

### Correções

- O **Auto-Stash** agora sempre devolve suas alterações locais, inclusive quando o checkout ou o pull falha, e a branch anterior é restaurada mesmo se a build falhar ou for cancelada.
- O `ProjectVersion` gravado no `DefaultGame.ini` é revertido após a build quando o Git Sync roda, evitando working tree sujo na execução seguinte.
- O Depot de servidor usa a pasta `*Server` quando cliente e servidor compartilham a plataforma.
- `steamcmd` que reporta `ERROR!` ou `Login Failure` não é mais tratado como upload concluído.
- Edições feitas no perfil durante uma build não são mais sobrescritas ao incrementar o número da build.
- Configurações, perfis, histórico, cofre, fila e agendamentos são gravados de forma atômica. Arquivos corrompidos são isolados em vez de impedir o app de abrir.
- O limite do histórico não remove mais builds fixadas, e não é mais possível iniciar duas execuções ao mesmo tempo (janela + bandeja).
- A política de retenção também apaga os `.zip` das builds antigas.
- "Somente upload" usa a mesma pasta de origem na Revisão, na execução e na bandeja.
- Corrigidos os acentos quebrados na tela de Boas-vindas e nas Configurações.

### Bastidores

- CI em pull requests (TypeScript, build do frontend, clippy e testes Rust no Windows) e verificação automática de encoding UTF-8.
- O `App.tsx` foi dividido em hooks, contexto e telas, o que facilita a evolução da interface.
