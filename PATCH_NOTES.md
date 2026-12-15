## [v2.2.1] — Hotfix · Build sem atualizar a branch

### Correções

- **Build de branch antiga sem pull**: a revisão da build ganhou a opção **"Atualizar a branch com o remoto (pull) antes da build"**. Desmarcada, a build usa a branch exatamente como está na sua máquina, só para essa execução, sem mudar o perfil. Serve para testar uma branch de feature antiga antes de mergear na master.
- O **"Pull fast-forward antes da build"** do perfil agora também vale no modo **Git Worktree isolada**: desmarcado, a worktree usa a branch local em vez da versão do remoto.
- Quando o pull é pulado, o log avisa quantos commits a branch local está atrás ou à frente do remoto.
- Quando a branch local divergiu do remoto, o erro agora explica o que aconteceu e como buildar sem atualizar, em vez de mostrar só a saída do Git.
- Pelo MCP, o override `gitPull: false` faz o mesmo numa execução pedida por um agente.
